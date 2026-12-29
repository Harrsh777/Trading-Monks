import type { OptionType, Timeframe } from './types';
import type { ExtendedOHLCBar } from './supabase-db';

/**
 * On-Demand Upstox Expired Options Fetcher + Non-Blocking Supabase Cache.
 *
 * Benefits:
 *  - Zero bulk backfills needed (works for ANY strike ±1000/±1500/±3000 pts and ANY expiry!)
 *  - Caches contract lists in memory per expiry_date (eliminates repeated contract-list calls)
 *  - Graceful fallback: if Supabase cache write fails (e.g. free-tier disk full),
 *    candles are STILL returned to the user chart immediately with zero crash!
 */

const NIFTY_KEY = 'NSE_INDEX|Nifty 50';

// In-memory cache of expiry -> Map<"strike|CE", instrument_key>
const contractCache = new Map<string, Map<string, string>>();
// In-memory candle cache for hot session re-clicks (short TTL, zero DB load)
const hotCandleCache = new Map<string, { ts: number; bars: ExtendedOHLCBar[] }>();
const HOT_TTL_MS = 5 * 60 * 1000;
// In-memory cache of Upstox expiries + exact real trading dates (1 hour TTL)
let expiriesCache: { ts: number; expiries: string[]; dates: string[] } | null = null;
const EXPIRIES_TTL_MS = 60 * 60 * 1000;

export async function getUpstoxExpiriesAndDates(): Promise<{
  expiries: string[];
  dates: string[];
}> {
  const token = getUpstoxToken();
  if (!token) throw new Error('UPSTOX_ACCESS_TOKEN not configured');

  if (expiriesCache && Date.now() - expiriesCache.ts < EXPIRIES_TTL_MS) {
    return { expiries: expiriesCache.expiries, dates: expiriesCache.dates };
  }

  const res = await fetch(
    `https://api.upstox.com/v2/expired-instruments/expiries?instrument_key=${encodeURIComponent(NIFTY_KEY)}`,
    {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    }
  );
  if (!res.ok) throw new Error(`Upstox expiries HTTP ${res.status}`);
  const json = (await res.json()) as { data?: string[] };
  const expiries = (json.data || []).sort();

  // Fetch exact real NIFTY 50 trading dates so ALL NSE market holidays are excluded automatically!
  let dates: string[] = [];
  if (expiries.length > 0) {
    const fromDate = expiries[0];
    const toDate = expiries[expiries.length - 1];
    try {
      const dayRes = await fetch(
        `https://api.upstox.com/v2/historical-candle/${encodeURIComponent(NIFTY_KEY)}/day/${toDate}/${fromDate}`,
        {
          headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(10000),
          cache: 'no-store',
        }
      );
      if (dayRes.ok) {
        const dayJson = (await dayRes.json()) as {
          data?: { candles?: [string, ...number[]][] };
        };
        const set = new Set<string>();
        for (const bar of dayJson?.data?.candles || []) {
          const ts = Math.floor(Date.parse(bar[0]) / 1000);
          set.add(new Date((ts + 19800) * 1000).toISOString().slice(0, 10));
        }
        dates = Array.from(set).sort();
      }
    } catch {
      // Fallback below
    }

    // Fallback to Mon-Fri only if daily calendar request failed
    if (dates.length === 0) {
      const cur = new Date(`${fromDate}T00:00:00Z`);
      const end = new Date(`${toDate}T00:00:00Z`);
      while (cur <= end) {
        const dow = cur.getUTCDay();
        if (dow !== 0 && dow !== 6) dates.push(cur.toISOString().slice(0, 10));
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }
  }

  if (expiries.length > 0) expiriesCache = { ts: Date.now(), expiries, dates };
  return { expiries, dates };
}

// Cache NIFTY spot close per session date (immutable historical data)
const spotCloseCache = new Map<string, number>();

export async function getUpstoxNiftySpotClose(dateStr: string): Promise<number | null> {
  const cached = spotCloseCache.get(dateStr);
  if (cached) return cached;
  const token = getUpstoxToken();
  if (!token) return null;

  const fromDate = addDays(dateStr, -5);
  const res = await fetch(
    `https://api.upstox.com/v2/historical-candle/${encodeURIComponent(NIFTY_KEY)}/day/${dateStr}/${fromDate}`,
    {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    }
  );
  if (!res.ok) return null;
  const json = (await res.json()) as {
    data?: { candles?: [string, number, number, number, number][] };
  };
  const candles = json?.data?.candles || [];
  if (candles.length === 0) return null;
  // candles[0] is the latest day in [fromDate..dateStr]; use its open/close midpoint for stable ATM
  const c = candles[0];
  const refSpot = Number(c[4] ?? c[1]);
  if (!Number.isFinite(refSpot) || refSpot <= 0) return null;
  spotCloseCache.set(dateStr, refSpot);
  return refSpot;
}

export function resolveRelativeStrikeFromSpot(spot: number, relStrike: string): number {
  const atm = Math.round(spot / 50) * 50;
  const upper = relStrike.toUpperCase();
  if (upper === 'ATM') return atm;
  const m = upper.match(/^ATM([+-]\d+)$/);
  return m ? atm + Number(m[1]) * 50 : atm;
}

function getUpstoxToken(): string | null {
  const tok = (process.env.UPSTOX_ACCESS_TOKEN || '').trim();
  return tok || null;
}

export function isUpstoxOnDemandConfigured(): boolean {
  return getUpstoxToken() !== null;
}

function toUpstoxInterval(tf: Timeframe): string {
  if (tf === '1m') return '1minute';
  if (tf === '15m') return '15minute';
  return '5minute';
}

function addDays(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

async function fetchContractsForExpiry(expiryDate: string, token: string): Promise<Map<string, string>> {
  const cached = contractCache.get(expiryDate);
  if (cached) return cached;

  const res = await fetch(
    `https://api.upstox.com/v2/expired-instruments/option/contract?instrument_key=${encodeURIComponent(NIFTY_KEY)}&expiry_date=${encodeURIComponent(expiryDate)}`,
    {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    }
  );
  if (!res.ok) {
    throw new Error(`Upstox contract list HTTP ${res.status} for expiry ${expiryDate}`);
  }
  const json = (await res.json()) as {
    data?: { strike_price: number; instrument_type: string; instrument_key: string }[];
  };
  const map = new Map<string, string>();
  for (const c of json.data || []) {
    const key = `${Number(c.strike_price)}|${String(c.instrument_type).toUpperCase()}`;
    map.set(key, c.instrument_key);
  }
  if (map.size > 0) contractCache.set(expiryDate, map);
  return map;
}

async function saveToSupabaseCacheBestEffort(
  bars: ExtendedOHLCBar[],
  expiryDate: string,
  strikePrice: number,
  optionType: OptionType,
  timeframe: Timeframe
): Promise<void> {
  if (bars.length === 0) return;
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  if (!url || !key) return;

  const relKey = `FX_${strikePrice}`;
  const payload = bars.map((b) => ({
    underlying: 'NIFTY',
    expiry_flag: 'WEEK',
    expiry_code: 1,
    expiry_date: expiryDate,
    relative_strike: relKey,
    strike_price: strikePrice,
    option_type: optionType,
    timeframe,
    trade_date: b.tradeDate,
    ts: b.timestamp,
    open: b.open,
    high: b.high,
    low: b.low,
    close: b.close,
    volume: b.volume ?? 0,
    oi: b.oi ?? 0,
    iv: null,
    spot: null,
    is_expiry_day: b.tradeDate === expiryDate,
    source: 'upstox_ondemand',
  }));

  try {
    const chunkSize = 500;
    for (let i = 0; i < payload.length; i += chunkSize) {
      await fetch(
        `${url}/rest/v1/tm_options_ohlc?on_conflict=underlying,expiry_flag,expiry_code,relative_strike,option_type,timeframe,ts`,
        {
          method: 'POST',
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify(payload.slice(i, i + chunkSize)),
          signal: AbortSignal.timeout(8000),
        }
      );
    }
  } catch {
    // Non-fatal: DB cache write failure (e.g. disk full) never breaks chart display
  }
}

export async function fetchUpstoxOptionOnDemand(params: {
  expiryDate: string;
  strikePrice: number;
  optionType: OptionType;
  timeframe: Timeframe;
  date: string; // YYYY-MM-DD session date (range start)
  toDate?: string; // optional range end (e.g. expiryDate for full bi-weekly view!)
}): Promise<{ bars: ExtendedOHLCBar[]; source: 'hot_cache' | 'upstox_live'; latencyMs: number }> {
  const startMs = Date.now();
  const token = getUpstoxToken();
  if (!token) {
    throw new Error('UPSTOX_ACCESS_TOKEN not configured');
  }

  const effectiveToDate =
    params.toDate && params.toDate >= params.date ? params.toDate : params.date;
  const cacheKey = `${params.expiryDate}|${params.strikePrice}|${params.optionType}|${params.timeframe}|${params.date}|${effectiveToDate}`;
  const hot = hotCandleCache.get(cacheKey);
  if (hot && Date.now() - hot.ts < HOT_TTL_MS) {
    return { bars: hot.bars, source: 'hot_cache', latencyMs: Date.now() - startMs };
  }

  const contracts = await fetchContractsForExpiry(params.expiryDate, token);
  const instrumentKey = contracts.get(`${params.strikePrice}|${params.optionType}`);
  if (!instrumentKey) {
    return { bars: [], source: 'upstox_live', latencyMs: Date.now() - startMs };
  }

  const interval = toUpstoxInterval(params.timeframe);
  // 1 single Upstox API call returns the entire range [date..effectiveToDate]!
  const fromDate = params.date;
  const toDate = effectiveToDate;

  const res = await fetch(
    `https://api.upstox.com/v2/expired-instruments/historical-candle/${encodeURIComponent(instrumentKey)}/${interval}/${toDate}/${fromDate}`,
    {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    }
  );
  if (!res.ok) {
    throw new Error(`Upstox candle HTTP ${res.status} for ${params.strikePrice} ${params.optionType}`);
  }

  const json = (await res.json()) as {
    data?: { candles?: [string, number, number, number, number, number, number][] };
  };
  const raw = json?.data?.candles || [];

  const bars: ExtendedOHLCBar[] = raw
    .map((bar) => {
      const ts = Math.floor(Date.parse(bar[0]) / 1000);
      const tradeDate = new Date((ts + 19800) * 1000).toISOString().slice(0, 10);
      return {
        timestamp: ts,
        open: Number(bar[1]),
        high: Number(bar[2]),
        low: Number(bar[3]),
        close: Number(bar[4]),
        volume: Math.round(Number(bar[5] ?? 0)),
        oi: Math.round(Number(bar[6] ?? 0)),
        iv: null,
        spot: null,
        strikePrice: params.strikePrice,
        tradeDate,
        isExpiryDay: tradeDate === params.expiryDate,
      };
    })
    .filter((b) => b.tradeDate >= params.date && b.tradeDate <= effectiveToDate)
    .sort((a, b) => a.timestamp - b.timestamp);

  hotCandleCache.set(cacheKey, { ts: Date.now(), bars });

  // Non-blocking best-effort write to Supabase cache
  void saveToSupabaseCacheBestEffort(
    bars,
    params.expiryDate,
    params.strikePrice,
    params.optionType,
    params.timeframe
  );

  return { bars, source: 'upstox_live', latencyMs: Date.now() - startMs };
}

/**
 * Fetches NIFTY 50 spot intraday candles from Upstox for parallel display
 * beside the Combined Option chart. Uses the same hot cache TTL and date range.
 */
export async function fetchUpstoxNiftyIntraday(params: {
  timeframe: Timeframe;
  date: string; // YYYY-MM-DD range start
  toDate?: string; // optional range end (defaults to date)
}): Promise<{ bars: ExtendedOHLCBar[]; source: 'hot_cache' | 'upstox_live'; latencyMs: number }> {
  const startMs = Date.now();
  const token = getUpstoxToken();
  if (!token) {
    throw new Error('UPSTOX_ACCESS_TOKEN not configured');
  }

  const effectiveToDate =
    params.toDate && params.toDate >= params.date ? params.toDate : params.date;
  const cacheKey = `NIFTY_SPOT|${params.timeframe}|${params.date}|${effectiveToDate}`;
  const hot = hotCandleCache.get(cacheKey);
  if (hot && Date.now() - hot.ts < HOT_TTL_MS) {
    return { bars: hot.bars, source: 'hot_cache', latencyMs: Date.now() - startMs };
  }

  // Upstox v2 /historical-candle only supports '1minute' and '30minute' (NOT '5minute' / '15minute').
  // Fetch 1minute bars and resample cleanly into 5m / 15m IST-aligned candles.
  const res = await fetch(
    `https://api.upstox.com/v2/historical-candle/${encodeURIComponent(NIFTY_KEY)}/1minute/${effectiveToDate}/${params.date}`,
    {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    }
  );
  if (!res.ok) {
    throw new Error(`Upstox NIFTY spot HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    data?: { candles?: [string, number, number, number, number, number?, number?][] };
  };
  const raw = json?.data?.candles || [];

  const bars1m: ExtendedOHLCBar[] = raw
    .map((bar) => {
      const ts = Math.floor(Date.parse(bar[0]) / 1000);
      const tradeDate = new Date((ts + 19800) * 1000).toISOString().slice(0, 10);
      return {
        timestamp: ts,
        open: Number(bar[1]),
        high: Number(bar[2]),
        low: Number(bar[3]),
        close: Number(bar[4]),
        volume: Math.round(Number(bar[5] ?? 0)),
        oi: Math.round(Number(bar[6] ?? 0)),
        iv: null,
        spot: Number(bar[4]),
        tradeDate,
      };
    })
    .filter((b) => b.tradeDate >= params.date && b.tradeDate <= effectiveToDate)
    .sort((a, b) => a.timestamp - b.timestamp);

  const bucketSec = params.timeframe === '1m' ? 60 : params.timeframe === '15m' ? 900 : 300;
  let bars: ExtendedOHLCBar[];
  if (bucketSec === 60) {
    bars = bars1m;
  } else {
    const grouped = new Map<number, ExtendedOHLCBar>();
    for (const b of bars1m) {
      const istTs = b.timestamp + 19800;
      const bucketTs = Math.floor(istTs / bucketSec) * bucketSec - 19800;
      const existing = grouped.get(bucketTs);
      if (!existing) {
        grouped.set(bucketTs, { ...b, timestamp: bucketTs });
      } else {
        existing.high = Math.max(existing.high, b.high);
        existing.low = Math.min(existing.low, b.low);
        existing.close = b.close;
        existing.spot = b.close;
        existing.volume += b.volume;
        existing.oi = b.oi;
      }
    }
    bars = Array.from(grouped.values()).sort((a, b) => a.timestamp - b.timestamp);
  }

  hotCandleCache.set(cacheKey, { ts: Date.now(), bars });
  return { bars, source: 'upstox_live', latencyMs: Date.now() - startMs };
}
