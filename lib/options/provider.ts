import type { OptionCandle, OptionType, Timeframe } from './types';

/**
 * Pluggable Options Data Provider Interface.
 *
 * When you connect your live broker / market-data API (e.g., Dhan, Upstox,
 * Zerodha Kite, ICICI Breeze, TrueData, or a custom REST service), implement
 * `ExternalHttpOptionsProvider` below or swap `getOptionsProvider()`.
 */
export interface OptionsDataProvider {
  readonly mode: 'mock' | 'external-api';
  fetchExpiries(underlying: string): Promise<string[]>;
  fetchStrikes(underlying: string, expiryDate: string): Promise<number[]>;
  fetchOptionChainCandles(params: {
    underlying: string;
    expiryDate: string;
    timeframe: Timeframe;
    days?: number;
    strikes?: number[];
  }): Promise<OptionCandle[]>;
}

/**
 * Skeleton HTTP adapter for plugging in an external Options Data API.
 * Configure via environment variables in `.env.local`:
 *   OPTIONS_API_BASE_URL=https://your-api.example.com
 *   OPTIONS_API_KEY=your_api_key
 */
export class ExternalHttpOptionsProvider implements OptionsDataProvider {
  readonly mode = 'external-api' as const;
  private baseUrl: string;
  private apiKey: string;

  constructor(baseUrl: string, apiKey: string = '') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiKey = apiKey;
  }

  private get headers(): HeadersInit {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) {
      h['Authorization'] = `Bearer ${this.apiKey}`;
    }
    return h;
  }

  async fetchExpiries(underlying: string): Promise<string[]> {
    const res = await fetch(
      `${this.baseUrl}/options/expiries?underlying=${encodeURIComponent(underlying)}`,
      { headers: this.headers }
    );
    if (!res.ok) throw new Error(`External API error (expiries): ${res.status} ${res.statusText}`);
    const data = await res.json();
    return Array.isArray(data) ? data : data.expiries ?? [];
  }

  async fetchStrikes(underlying: string, expiryDate: string): Promise<number[]> {
    const res = await fetch(
      `${this.baseUrl}/options/strikes?underlying=${encodeURIComponent(underlying)}&expiry=${encodeURIComponent(expiryDate)}`,
      { headers: this.headers }
    );
    if (!res.ok) throw new Error(`External API error (strikes): ${res.status} ${res.statusText}`);
    const data = await res.json();
    return Array.isArray(data) ? data : data.strikes ?? [];
  }

  async fetchOptionChainCandles(params: {
    underlying: string;
    expiryDate: string;
    timeframe: Timeframe;
    days?: number;
    strikes?: number[];
  }): Promise<OptionCandle[]> {
    const qs = new URLSearchParams({
      underlying: params.underlying,
      expiry: params.expiryDate,
      timeframe: params.timeframe,
    });
    if (params.days) qs.set('days', String(params.days));
    if (params.strikes?.length) qs.set('strikes', params.strikes.join(','));

    const res = await fetch(`${this.baseUrl}/options/candles?${qs.toString()}`, {
      headers: this.headers,
    });
    if (!res.ok) throw new Error(`External API error (candles): ${res.status} ${res.statusText}`);
    const payload = await res.json();
    const rawItems = Array.isArray(payload) ? payload : payload.candles ?? [];

    return rawItems.map((item: Record<string, unknown>) =>
      this.mapExternalCandle(item, params.underlying, params.expiryDate, params.timeframe)
    );
  }

  /**
   * Adjust this mapper to match your external API's field names.
   */
  protected mapExternalCandle(
    raw: Record<string, unknown>,
    fallbackUnderlying: string,
    fallbackExpiry: string,
    fallbackTimeframe: Timeframe
  ): OptionCandle {
    const rawTs = Number(raw.timestamp ?? raw.time ?? raw.t ?? 0);
    // Normalize milliseconds to seconds automatically
    const timestamp = rawTs > 1e12 ? Math.floor(rawTs / 1000) : rawTs;

    return {
      underlying: String(raw.underlying ?? raw.symbol ?? fallbackUnderlying).toUpperCase(),
      expiryDate: String(raw.expiryDate ?? raw.expiry_date ?? raw.expiry ?? fallbackExpiry),
      strikePrice: Number(raw.strikePrice ?? raw.strike_price ?? raw.strike ?? 0),
      optionType: (String(raw.optionType ?? raw.option_type ?? raw.type ?? 'CE').toUpperCase() ===
      'PE'
        ? 'PE'
        : 'CE') as OptionType,
      timeframe: String(raw.timeframe ?? fallbackTimeframe) as Timeframe,
      timestamp,
      open: Number(raw.open ?? raw.o ?? 0),
      high: Number(raw.high ?? raw.h ?? 0),
      low: Number(raw.low ?? raw.l ?? 0),
      close: Number(raw.close ?? raw.c ?? 0),
      volume: Number(raw.volume ?? raw.v ?? 0),
      oi: Number(raw.oi ?? raw.open_interest ?? 0),
    };
  }
}

/**
 * Deterministic pseudo-random helper so seeded options chains are realistic & reproducible.
 */
function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/**
 * Approximate Black-Scholes-inspired option price (intrinsic + time value + volatility skew)
 * so strike-wise premiums behave naturally across ITM, ATM, and far OTM CE/PE options.
 */
function computeOptionPremium(
  spot: number,
  strike: number,
  optionType: OptionType,
  dteDays: number,
  iv: number
): number {
  const t = Math.max(dteDays, 0.05) / 365;
  const sqrtT = Math.sqrt(t);

  // Intrinsic value
  const intrinsic =
    optionType === 'CE' ? Math.max(0, spot - strike) : Math.max(0, strike - spot);

  // Moneyness distance normalized by expected move
  const expectedMove = spot * iv * sqrtT;
  const moneyness = (spot - strike) / Math.max(expectedMove, 1);

  // Slight put skew (real Indian index options carry higher IV on downside PEs)
  const skewMultiplier =
    optionType === 'PE' && strike < spot
      ? 1 + Math.min(0.35, ((spot - strike) / spot) * 3.5)
      : optionType === 'CE' && strike > spot
        ? 1 + Math.min(0.15, ((strike - spot) / spot) * 1.5)
        : 1;

  // Bell-shaped time value peaked at ATM
  const atmTimeValue = 0.4 * expectedMove * skewMultiplier;
  const timeValue = atmTimeValue * Math.exp(-0.5 * moneyness * moneyness);

  // Realistic tick floor
  const total = intrinsic + timeValue;
  return Math.max(0.5, Math.round(total * 20) / 20);
}

/**
 * Returns the next `count` Thursday dates (YYYY-MM-DD) relative to a reference date.
 */
function getUpcomingThursdays(refDate: Date, count: number): string[] {
  const expiries: string[] = [];
  const d = new Date(Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate()));
  const day = d.getUTCDay();
  let daysToThu = (4 - day + 7) % 7;
  if (daysToThu < 2) daysToThu += 7; // Ensure at least 2 days ahead
  d.setUTCDate(d.getUTCDate() + daysToThu);

  for (let i = 0; i < count; i++) {
    expiries.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 7);
  }
  return expiries;
}

/**
 * Generates weekday market session timestamps (IST 09:15 to 15:25/15:30) as Unix epoch seconds.
 */
function generateSessionTimestamps(
  days: number,
  timeframe: Timeframe,
  endDate: Date
): { timestamp: number; sessionIndex: number; barInSession: number; totalBarsInSession: number; dteBase: number }[] {
  const stepMin = timeframe === '1m' ? 1 : timeframe === '15m' ? 15 : 5;
  const marketMinutes = 375; // 09:15 to 15:30 IST
  const barsPerDay = Math.floor(marketMinutes / stepMin);

  const sessionDates: Date[] = [];
  const cursor = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate()));

  while (sessionDates.length < days) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      sessionDates.unshift(new Date(cursor));
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  const out: { timestamp: number; sessionIndex: number; barInSession: number; totalBarsInSession: number; dteBase: number }[] = [];
  sessionDates.forEach((dateObj, sessionIndex) => {
    const y = dateObj.getUTCFullYear();
    const m = dateObj.getUTCMonth();
    const d = dateObj.getUTCDate();
    // 09:15 IST = 03:45 UTC
    const openUtcSec = Math.floor(Date.UTC(y, m, d, 3, 45, 0) / 1000);
    const dteBase = sessionDates.length - sessionIndex;

    for (let b = 0; b < barsPerDay; b++) {
      out.push({
        timestamp: openUtcSec + b * stepMin * 60,
        sessionIndex,
        barInSession: b,
        totalBarsInSession: barsPerDay,
        dteBase,
      });
    }
  });

  return out;
}

export const DEFAULT_NIFTY_STRIKES: number[] = [
  24000, 24200, 24400, 24500, 24600, 24800, 25000, 25200, 25400, 25500, 25600, 25800, 26000, 26200,
];

/**
 * Generates a realistic multi-strike, multi-expiry NIFTY options chain for testing
 * the complete end-to-end platform before an external live API is attached.
 */
export class MockOptionsChainProvider implements OptionsDataProvider {
  readonly mode = 'mock' as const;

  async fetchExpiries(): Promise<string[]> {
    // Use current date anchored nicely so historical dates are realistic
    const ref = new Date('2026-12-23T00:00:00Z');
    return getUpcomingThursdays(ref, 2);
  }

  async fetchStrikes(): Promise<number[]> {
    return DEFAULT_NIFTY_STRIKES;
  }

  async fetchOptionChainCandles(params: {
    underlying: string;
    expiryDate: string;
    timeframe: Timeframe;
    days?: number;
    strikes?: number[];
  }): Promise<OptionCandle[]> {
    const underlying = params.underlying.toUpperCase();
    const expiryDate = params.expiryDate;
    const timeframe = params.timeframe;
    const days = params.days ?? (timeframe === '1m' ? 2 : 5);
    const strikes = params.strikes?.length ? params.strikes : DEFAULT_NIFTY_STRIKES;

    const expiryDateObj = new Date(`${expiryDate}T10:00:00Z`);
    const refEnd = new Date('2026-12-22T00:00:00Z');
    const sessions = generateSessionTimestamps(days, timeframe, refEnd);
    const rng = createRng(
      expiryDate.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17) +
        (timeframe === '1m' ? 1 : timeframe === '15m' ? 15 : 5)
    );

    // 1. Simulate realistic underlying NIFTY spot OHLC path around ~25,150
    let spot = 25120 + (rng() - 0.5) * 180;
    let iv = 0.145; // 14.5% baseline IV
    let regime = rng() > 0.5 ? 1 : -1;

    const spotBars = sessions.map((s, idx) => {
      // Overnight gap between sessions
      if (s.barInSession === 0 && idx > 0) {
        spot += (rng() - 0.5) * 120;
        iv = Math.max(0.11, Math.min(0.24, iv + (rng() - 0.5) * 0.015));
      }

      // Occasional trend regime shift
      if (rng() < 0.035) {
        regime *= -1;
      }

      const stepVol = timeframe === '1m' ? 0.0007 : timeframe === '15m' ? 0.0024 : 0.0014;
      const drift = regime * spot * stepVol * 0.16;
      const shock = (rng() - 0.5) * 2 * spot * stepVol;
      const open = spot;
      const close = Math.max(24100, Math.min(26100, open + drift + shock));
      const wickUp = Math.abs((rng() - 0.15) * spot * stepVol * 1.15);
      const wickDown = Math.abs((rng() - 0.15) * spot * stepVol * 1.15);
      const high = Math.max(open, close) + wickUp;
      const low = Math.min(open, close) - wickDown;

      // IV breathes slightly inversely with spot moves
      iv = Math.max(
        0.105,
        Math.min(0.26, iv - ((close - open) / open) * 0.8 + (rng() - 0.5) * 0.0025)
      );

      spot = close;

      // Remaining DTE from this bar to expiry
      const barDateMs = s.timestamp * 1000;
      const dteDays = Math.max(
        0.08,
        (expiryDateObj.getTime() - barDateMs) / (1000 * 3600 * 24)
      );

      return { ...s, open, high, low, close, iv, dteDays };
    });

    // 2. Price every strike (CE & PE) synchronously on the exact same timestamps
    const candles: OptionCandle[] = [];
    for (const strike of strikes) {
      for (const optionType of ['CE', 'PE'] as OptionType[]) {
        let prevClose: number | null = null;
        for (const sb of spotBars) {
          const openRaw = computeOptionPremium(sb.open, strike, optionType, sb.dteDays, sb.iv);
          const closeRaw = computeOptionPremium(sb.close, strike, optionType, sb.dteDays, sb.iv);

          // Continuity with tiny realistic bid-ask jitter
          const open =
            prevClose === null || sb.barInSession === 0
              ? openRaw
              : Math.max(0.5, Math.round((prevClose * 0.7 + openRaw * 0.3) * 20) / 20);
          const noise = (rng() - 0.5) * Math.max(0.2, closeRaw * 0.025);
          const close = Math.max(0.5, Math.round((closeRaw + noise) * 20) / 20);

          const pAtSpotHigh = computeOptionPremium(sb.high, strike, optionType, sb.dteDays, sb.iv * 1.02);
          const pAtSpotLow = computeOptionPremium(sb.low, strike, optionType, sb.dteDays, sb.iv * 0.99);

          const high = Math.max(
            open,
            close,
            Math.round(Math.max(pAtSpotHigh, pAtSpotLow) * (1 + rng() * 0.015) * 20) / 20
          );
          const low = Math.max(
            0.05,
            Math.min(
              open,
              close,
              Math.round(Math.min(pAtSpotHigh, pAtSpotLow) * (1 - rng() * 0.015) * 20) / 20
            )
          );

          // Realistic volume & OI (higher near ATM and open/close)
          const distanceFactor = Math.exp(-Math.pow((sb.close - strike) / 600, 2));
          const sessionEdgeBoost =
            sb.barInSession < 4 || sb.barInSession > sb.totalBarsInSession - 5 ? 1.8 : 1.0;
          const volume = Math.max(
            150,
            Math.floor((8000 + rng() * 14000) * (0.25 + distanceFactor) * sessionEdgeBoost)
          );
          const oi = Math.floor((450000 + rng() * 350000) * (0.3 + distanceFactor));

          candles.push({
            underlying,
            expiryDate,
            strikePrice: strike,
            optionType,
            timeframe,
            timestamp: sb.timestamp,
            open,
            high,
            low,
            close,
            volume,
            oi,
          });

          prevClose = close;
        }
      }
    }

    return candles;
  }
}

export function isExternalApiConfigured(): boolean {
  return Boolean(process.env.OPTIONS_API_BASE_URL && process.env.OPTIONS_API_BASE_URL.trim().length > 0);
}

export function getOptionsProvider(): OptionsDataProvider {
  const baseUrl = process.env.OPTIONS_API_BASE_URL?.trim();
  if (baseUrl) {
    return new ExternalHttpOptionsProvider(baseUrl, process.env.OPTIONS_API_KEY?.trim() ?? '');
  }
  return new MockOptionsChainProvider();
}
