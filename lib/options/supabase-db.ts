import type { OHLCBar, OptionType, Timeframe } from './types';

export interface SupabaseOptionRow {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  oi: number | null;
  iv: number | null;
  spot: number | null;
  strike_price: number;
  trade_date: string;
  is_expiry_day: boolean;
  relative_strike: string;
  option_type: OptionType;
}

export interface ExtendedOHLCBar extends OHLCBar {
  oi?: number;
  iv?: number | null;
  spot?: number | null;
  strikePrice?: number;
  tradeDate?: string;
  isExpiryDay?: boolean;
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  if (!url || !key) return null;
  return { url, key };
}

export function isSupabaseOptionsConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

async function supabaseRequest(
  path: string,
  options: { prefer?: string } = {}
): Promise<{ data: unknown; contentRange: string | null }> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error('Supabase credentials are not configured in environment variables.');
  }

  const headers: Record<string, string> = {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    Accept: 'application/json',
  };
  if (options.prefer) {
    headers['Prefer'] = options.prefer;
  }

  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    headers,
    cache: 'no-store',
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase query failed (${res.status}): ${body.slice(0, 300)}`);
  }

  const data = await res.json();
  return {
    data,
    contentRange: res.headers.get('content-range'),
  };
}

function parseTotalFromContentRange(range: string | null): number {
  if (!range) return 0;
  const slash = range.lastIndexOf('/');
  if (slash === -1) return 0;
  const total = Number(range.slice(slash + 1));
  return Number.isFinite(total) ? total : 0;
}

function sortRelativeStrikes(strikes: string[]): string[] {
  const toOffset = (s: string): number => {
    const upper = s.toUpperCase();
    if (upper === 'ATM') return 0;
    const m = upper.match(/^ATM([+-]\d+)$/);
    return m ? Number(m[1]) : 999;
  };
  return [...strikes].sort((a, b) => toOffset(a) - toOffset(b));
}

export async function getSupabaseTotalOptionCandles(): Promise<number> {
  // Use Postgres estimated row count for instant <50ms response on 1M+ row table
  const { contentRange } = await supabaseRequest('tm_options_ohlc?select=id&limit=1', {
    prefer: 'count=estimated',
  });
  return parseTotalFromContentRange(contentRange);
}

/**
 * Loads distinct synced dates, relative strikes, and expiry-day dates from tm_sync_log
 * using just 2 fast single-page requests (~100ms total instead of scanning 15+ pages!).
 */
export async function getSupabaseOptionsSummary(underlying: string = 'NIFTY', timeframe: Timeframe = '5m') {
  const u = encodeURIComponent(underlying.toUpperCase());
  const tf = encodeURIComponent(timeframe);

  // 1. All trading dates come from ATM CE rows alone (~750 rows = 1 request!)
  const [datesRes, strikesRes] = await Promise.all([
    supabaseRequest(
      `tm_sync_log?select=trade_date&underlying=eq.${u}&timeframe=eq.${tf}&relative_strike=eq.ATM&option_type=eq.CE&status=eq.ok&order=trade_date.asc&limit=1000`
    ),
    // 2. Get available relative strikes from the most recent synced trading date (~42 rows = 1 request!)
    supabaseRequest(
      `tm_sync_log?select=relative_strike&underlying=eq.${u}&timeframe=eq.${tf}&option_type=eq.CE&status=eq.ok&order=trade_date.desc&limit=100`
    ),
  ]);

  const dateRows = Array.isArray(datesRes.data)
    ? (datesRes.data as { trade_date: string }[])
    : [];
  const strikeRows = Array.isArray(strikesRes.data)
    ? (strikesRes.data as { relative_strike: string }[])
    : [];

  const dateSet = new Set(dateRows.map((r) => r.trade_date));
  const dates = Array.from(dateSet).sort();
  const relativeStrikes = sortRelativeStrikes(
    Array.from(new Set(strikeRows.map((r) => r.relative_strike))).filter(
      (s) => !s.startsWith('FX_')
    )
  );

  // Derive exact weekly expiry dates, rolling back to the preceding trading day
  // when a scheduled expiry (Thursday pre-Sep 2025, Tuesday Sep 2025+) falls on a market holiday.
  const expirySet = new Set<string>();
  if (dates.length > 0) {
    const start = new Date(`${dates[0]}T00:00:00Z`);
    const end = new Date(`${dates[dates.length - 1]}T00:00:00Z`);
    // Helper: find latest trading date <= targetStr
    const findTradingOnOrBefore = (targetStr: string): string | null => {
      if (dateSet.has(targetStr)) return targetStr;
      for (let i = dates.length - 1; i >= 0; i--) {
        if (dates[i] <= targetStr) return dates[i];
      }
      return null;
    };

    const cur = new Date(start);
    while (cur <= end) {
      const iso = cur.toISOString().slice(0, 10);
      const dow = cur.getUTCDay(); // 2 = Tuesday, 4 = Thursday
      const isScheduledExpiry = iso < '2025-09-01' ? dow === 4 : dow === 2;
      if (isScheduledExpiry) {
        const actual = findTradingOnOrBefore(iso);
        // Guard against picking a date more than 4 days earlier (missing whole week)
        if (actual) {
          const diffDays =
            (new Date(`${iso}T00:00:00Z`).getTime() - new Date(`${actual}T00:00:00Z`).getTime()) /
            86400000;
          if (diffDays <= 4) expirySet.add(actual);
        }
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  }
  const expiryDates = Array.from(expirySet).sort();

  return {
    dates,
    expiryDates,
    relativeStrikes,
  };
}

/**
 * Fetches ordered option candles from Supabase tm_options_ohlc.
 * Supports either a relative strike (e.g. 'ATM', 'ATM+2') OR a numeric strikePrice.
 * Also supports `date` (single IST session) or `fromDate`/`toDate` range.
 */
export async function getSupabaseOptionCandles(params: {
  underlying?: string;
  relativeStrike?: string;
  strikePrice?: number;
  optionType: OptionType;
  timeframe?: Timeframe;
  expiryFlag?: 'WEEK' | 'MONTH';
  expiryCode?: number;
  expiryDate?: string | null;
  date?: string | null;
  fromDate?: string | null;
  toDate?: string | null;
  warmupBars?: number;
}): Promise<ExtendedOHLCBar[]> {
  const underlying = (params.underlying || 'NIFTY').toUpperCase();
  const timeframe = params.timeframe || '5m';
  const expiryFlag = params.expiryFlag || 'WEEK';
  const expiryCode = params.expiryCode || 1;
  const relStrike = params.relativeStrike?.toUpperCase() || null;

  const baseFilters = [
    `underlying=eq.${encodeURIComponent(underlying)}`,
    `timeframe=eq.${encodeURIComponent(timeframe)}`,
    `expiry_flag=eq.${encodeURIComponent(expiryFlag)}`,
    `expiry_code=eq.${encodeURIComponent(String(expiryCode))}`,
    `option_type=eq.${encodeURIComponent(params.optionType)}`,
  ];

  if (relStrike) {
    baseFilters.push(`relative_strike=eq.${encodeURIComponent(relStrike)}`);
  } else if (typeof params.strikePrice === 'number' && Number.isFinite(params.strikePrice)) {
    // Prefer exact fixed Upstox expired contracts (FX_<strike>) for the requested expiryDate if synced;
    // then any FX_<strike> on that date; otherwise fall back to Dhan rolling rows.
    const fxKey = `FX_${params.strikePrice}`;
    const commonFx = [
      ...baseFilters,
      `relative_strike=eq.${encodeURIComponent(fxKey)}`,
      ...(params.date
        ? [`trade_date=eq.${encodeURIComponent(params.date)}`]
        : [
            ...(params.fromDate ? [`trade_date=gte.${encodeURIComponent(params.fromDate)}`] : []),
            ...(params.toDate ? [`trade_date=lte.${encodeURIComponent(params.toDate)}`] : []),
          ]),
    ];
    let matchedExactExpiry = false;
    if (params.expiryDate) {
      const expCheck = await supabaseRequest(
        `tm_options_ohlc?select=id&${commonFx.join('&')}&expiry_date=eq.${encodeURIComponent(params.expiryDate)}&limit=1`
      );
      if (Array.isArray(expCheck.data) && expCheck.data.length > 0) {
        baseFilters.push(`relative_strike=eq.${encodeURIComponent(fxKey)}`);
        baseFilters.push(`expiry_date=eq.${encodeURIComponent(params.expiryDate)}`);
        matchedExactExpiry = true;
      }
    }
    if (!matchedExactExpiry) {
      const checkRes = await supabaseRequest(
        `tm_options_ohlc?select=id&${commonFx.join('&')}&limit=1`
      );
      const hasFixed = Array.isArray(checkRes.data) && checkRes.data.length > 0;
      if (hasFixed) {
        baseFilters.push(`relative_strike=eq.${encodeURIComponent(fxKey)}`);
      } else {
        baseFilters.push(`strike_price=eq.${encodeURIComponent(String(params.strikePrice))}`);
      }
    }
  } else {
    baseFilters.push('relative_strike=eq.ATM');
  }

  const selectCols =
    'ts,open,high,low,close,volume,oi,iv,spot,strike_price,trade_date,is_expiry_day,relative_strike,option_type';

  const dateFilters = [...baseFilters];
  if (params.date) {
    dateFilters.push(`trade_date=eq.${encodeURIComponent(params.date)}`);
  } else {
    if (params.fromDate) dateFilters.push(`trade_date=gte.${encodeURIComponent(params.fromDate)}`);
    if (params.toDate) dateFilters.push(`trade_date=lte.${encodeURIComponent(params.toDate)}`);
  }

  // Paginate safely so multi-day ranges never truncate at PostgREST's 1000-row cap
  const rows: SupabaseOptionRow[] = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data } = await supabaseRequest(
      `tm_options_ohlc?select=${selectCols}&${dateFilters.join('&')}&order=ts.asc&limit=${pageSize}&offset=${offset}`
    );
    const batch = Array.isArray(data) ? (data as SupabaseOptionRow[]) : [];
    rows.push(...batch);
    if (batch.length < pageSize || rows.length >= 10000) break;
    offset += pageSize;
  }

  // Optional warmup bars immediately BEFORE the requested window for accurate EMA50 / Supertrend / RSI / CCI.
  // CRITICAL: Only pull warmup bars for continuous relative strikes (ATM±N), AND constrain them
  // within the prior 7 days so an Exact numeric strike NEVER stitches stale candles from months ago (e.g. Feb -> Nov)!
  const warmupBars =
    relStrike && params.warmupBars && params.warmupBars > 0
      ? Math.min(params.warmupBars, 300)
      : 0;
  let warmupRows: SupabaseOptionRow[] = [];
  if (warmupBars > 0 && rows.length > 0) {
    const firstTs = rows[0].ts;
    const minWarmupTs = firstTs - 7 * 86400;
    const warmupFilters = [...baseFilters, `ts=lt.${firstTs}`, `ts=gte.${minWarmupTs}`];
    const { data } = await supabaseRequest(
      `tm_options_ohlc?select=${selectCols}&${warmupFilters.join('&')}&order=ts.desc&limit=${warmupBars}`
    );
    const batch = Array.isArray(data) ? (data as SupabaseOptionRow[]) : [];
    warmupRows = batch.reverse();
  }

  const allRows = warmupRows.length > 0 ? [...warmupRows, ...rows] : rows;

  return allRows.map((r) => ({
    timestamp: Number(r.ts),
    open: Number(r.open),
    high: Number(r.high),
    low: Number(r.low),
    close: Number(r.close),
    volume: Number(r.volume ?? 0),
    oi: r.oi != null ? Number(r.oi) : 0,
    iv: r.iv != null ? Number(r.iv) : null,
    spot: r.spot != null ? Number(r.spot) : null,
    strikePrice: Number(r.strike_price),
    tradeDate: r.trade_date,
    isExpiryDay: Boolean(r.is_expiry_day),
  }));
}

/**
 * Returns sorted numeric strike prices that actually exist in tm_options_ohlc
 * for a given date/timeframe (helps guide Exact strike selection).
 */
export async function getSupabaseAvailableStrikesForDate(
  underlying: string,
  date: string,
  timeframe: Timeframe = '5m'
): Promise<number[]> {
  const { data } = await supabaseRequest(
    `tm_options_ohlc?select=strike_price&underlying=eq.${encodeURIComponent(underlying.toUpperCase())}&timeframe=eq.${encodeURIComponent(timeframe)}&trade_date=eq.${encodeURIComponent(date)}&limit=1000`
  );
  const rows = Array.isArray(data) ? (data as { strike_price: number }[]) : [];
  const set = new Set<number>();
  for (const r of rows) {
    const n = Number(r.strike_price);
    if (Number.isFinite(n)) set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b);
}
