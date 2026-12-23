import type { OHLCBar, PriceSource } from './types';

export interface IndicatorPoint {
  time: number; // Unix epoch seconds
  value: number;
}

export interface SupertrendPoint {
  time: number;
  value: number;
  /** TradingView convention: -1 = bullish/uptrend (line below price), 1 = bearish/downtrend (line above price) */
  direction: -1 | 1;
}

export interface BollingerBandsResult {
  middle: IndicatorPoint[];
  upper: IndicatorPoint[];
  lower: IndicatorPoint[];
}

export function extractSourceValue(bar: OHLCBar, source: PriceSource = 'close'): number {
  switch (source) {
    case 'open':
      return bar.open;
    case 'high':
      return bar.high;
    case 'low':
      return bar.low;
    case 'hl2':
      return (bar.high + bar.low) / 2;
    case 'hlc3':
      return (bar.high + bar.low + bar.close) / 3;
    case 'ohlc4':
      return (bar.open + bar.high + bar.low + bar.close) / 4;
    case 'close':
    default:
      return bar.close;
  }
}

/**
 * Simple Moving Average (TradingView `ta.sma`)
 */
function calculateSMASeries(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return result;

  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) {
      sum -= values[i - period];
    }
    if (i >= period - 1) {
      result[i] = sum / period;
    }
  }
  return result;
}

/**
 * Wilder's Running Moving Average (TradingView `ta.rma`)
 * Seeded with SMA of the first `period` valid values.
 */
function calculateRMASeries(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return result;

  const alpha = 1 / period;
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let prev = sum / period;
  result[period - 1] = prev;

  for (let i = period; i < values.length; i++) {
    prev = alpha * values[i] + (1 - alpha) * prev;
    result[i] = prev;
  }
  return result;
}

/**
 * Exponential Moving Average (TradingView `ta.ema`)
 * Seeded with SMA of the first `period` values.
 * k = 2 / (period + 1)
 */
export function calculateEMA(
  bars: OHLCBar[],
  period: number,
  source: PriceSource = 'close'
): IndicatorPoint[] {
  const p = Math.max(1, Math.floor(period));
  if (bars.length < p) return [];

  const values = bars.map((b) => extractSourceValue(b, source));
  const k = 2 / (p + 1);

  let sum = 0;
  for (let i = 0; i < p; i++) {
    sum += values[i];
  }
  let ema = sum / p;

  const out: IndicatorPoint[] = [{ time: bars[p - 1].timestamp, value: round4(ema) }];
  for (let i = p; i < bars.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out.push({ time: bars[i].timestamp, value: round4(ema) });
  }
  return out;
}

/**
 * Bollinger Bands (TradingView `ta.bb`)
 * - Middle: SMA(source, period)
 * - StdDev: population standard deviation (divide by N), matching TradingView `ta.stdev`
 */
export function calculateBollingerBands(
  bars: OHLCBar[],
  period: number = 20,
  multiplier: number = 2,
  source: PriceSource = 'close'
): BollingerBandsResult {
  const p = Math.max(1, Math.floor(period));
  const result: BollingerBandsResult = { middle: [], upper: [], lower: [] };
  if (bars.length < p) return result;

  const values = bars.map((b) => extractSourceValue(b, source));
  const sma = calculateSMASeries(values, p);

  for (let i = p - 1; i < bars.length; i++) {
    const basis = sma[i]!;
    let varianceSum = 0;
    for (let j = i - p + 1; j <= i; j++) {
      const diff = values[j] - basis;
      varianceSum += diff * diff;
    }
    const stdDev = Math.sqrt(varianceSum / p);
    const dev = multiplier * stdDev;
    const ts = bars[i].timestamp;

    result.middle.push({ time: ts, value: round4(basis) });
    result.upper.push({ time: ts, value: round4(basis + dev) });
    result.lower.push({ time: ts, value: round4(basis - dev) });
  }

  return result;
}

/**
 * Supertrend (TradingView `ta.supertrend`)
 * - ATR computed via Wilder's RMA (`ta.rma`) of True Range.
 * - Direction: -1 = Uptrend (bullish, support line below price)
 *               1 = Downtrend (bearish, resistance line above price)
 */
export function calculateSupertrend(
  bars: OHLCBar[],
  atrPeriod: number = 10,
  multiplier: number = 3,
  source: PriceSource = 'hl2'
): SupertrendPoint[] {
  const p = Math.max(1, Math.floor(atrPeriod));
  if (bars.length < p) return [];

  // True Range
  const tr: number[] = new Array(bars.length);
  for (let i = 0; i < bars.length; i++) {
    if (i === 0) {
      tr[i] = bars[i].high - bars[i].low;
    } else {
      const h = bars[i].high;
      const l = bars[i].low;
      const prevClose = bars[i - 1].close;
      tr[i] = Math.max(h - l, Math.abs(h - prevClose), Math.abs(l - prevClose));
    }
  }

  const atr = calculateRMASeries(tr, p);
  const out: SupertrendPoint[] = [];

  let prevFinalUpper = 0;
  let prevFinalLower = 0;
  let prevSupertrend = 0;
  let prevDirection: -1 | 1 = 1;
  let initialized = false;

  for (let i = p - 1; i < bars.length; i++) {
    const currentAtr = atr[i];
    if (currentAtr === null) continue;

    const src = extractSourceValue(bars[i], source);
    const basicUpper = src + multiplier * currentAtr;
    const basicLower = src - multiplier * currentAtr;

    let finalUpper: number;
    let finalLower: number;

    if (!initialized) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      prevDirection = 1;
      prevSupertrend = finalUpper;
      initialized = true;
    } else {
      const prevClose = bars[i - 1].close;
      finalLower =
        basicLower > prevFinalLower || prevClose < prevFinalLower ? basicLower : prevFinalLower;
      finalUpper =
        basicUpper < prevFinalUpper || prevClose > prevFinalUpper ? basicUpper : prevFinalUpper;

      let direction: -1 | 1;
      if (prevSupertrend === prevFinalUpper) {
        direction = bars[i].close > finalUpper ? -1 : 1;
      } else {
        direction = bars[i].close < finalLower ? 1 : -1;
      }

      prevDirection = direction;
      prevSupertrend = direction === -1 ? finalLower : finalUpper;
    }

    prevFinalUpper = finalUpper;
    prevFinalLower = finalLower;

    out.push({
      time: bars[i].timestamp,
      value: round4(prevSupertrend),
      direction: prevDirection,
    });
  }

  return out;
}

/**
 * Relative Strength Index (TradingView `ta.rsi`)
 * Uses Wilder's RMA (`ta.rma`) smoothing for average gain and loss.
 */
export function calculateRSI(
  bars: OHLCBar[],
  period: number = 14,
  source: PriceSource = 'close'
): IndicatorPoint[] {
  const p = Math.max(1, Math.floor(period));
  if (bars.length <= p) return [];

  const values = bars.map((b) => extractSourceValue(b, source));
  const gains: number[] = [];
  const losses: number[] = [];

  for (let i = 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    gains.push(change > 0 ? change : 0);
    losses.push(change < 0 ? -change : 0);
  }

  const avgGains = calculateRMASeries(gains, p);
  const avgLosses = calculateRMASeries(losses, p);
  const out: IndicatorPoint[] = [];

  for (let i = p - 1; i < gains.length; i++) {
    const up = avgGains[i];
    const down = avgLosses[i];
    if (up === null || down === null) continue;

    let rsi: number;
    if (down === 0 && up === 0) {
      rsi = 50;
    } else if (down === 0) {
      rsi = 100;
    } else if (up === 0) {
      rsi = 0;
    } else {
      const rs = up / down;
      rsi = 100 - 100 / (1 + rs);
    }

    // gains[i] corresponds to bars[i + 1]
    out.push({ time: bars[i + 1].timestamp, value: round4(rsi) });
  }

  return out;
}

/**
 * Commodity Channel Index (TradingView `ta.cci`)
 * Default source: `hlc3` (Typical Price = (H + L + C) / 3)
 * Constant: 0.015 (Lambert's constant)
 * Mean Deviation = (1 / N) * sum(|source_i - SMA(source, N)|)
 */
export function calculateCCI(
  bars: OHLCBar[],
  period: number = 20,
  source: PriceSource = 'hlc3',
  constant: number = 0.015
): IndicatorPoint[] {
  const p = Math.max(1, Math.floor(period));
  if (bars.length < p) return [];

  const values = bars.map((b) => extractSourceValue(b, source));
  const sma = calculateSMASeries(values, p);
  const out: IndicatorPoint[] = [];

  for (let i = p - 1; i < bars.length; i++) {
    const mean = sma[i]!;
    let devSum = 0;
    for (let j = i - p + 1; j <= i; j++) {
      devSum += Math.abs(values[j] - mean);
    }
    const meanDev = devSum / p;
    const denom = constant * meanDev;
    const cci = denom === 0 ? 0 : (values[i] - mean) / denom;

    out.push({ time: bars[i].timestamp, value: round4(cci) });
  }

  return out;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
