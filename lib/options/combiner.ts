import type { CombinedOHLCBar, CombinedSeriesResult, OHLCBar, SyncReport } from './types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Strictly synchronizes CE and PE candle series by exact matching timestamp
 * and calculates Combined Strangle Premium OHLC:
 *   Open  = CE Open  + PE Open
 *   High  = CE High  + PE High
 *   Low   = CE Low   + PE Low
 *   Close = CE Close + PE Close
 *
 * Missing or mismatched timestamps are NEVER silently combined; they are
 * excluded from the combined series and explicitly reported in `syncReport`.
 */
export function combineOptionCandles(
  ceCandles: OHLCBar[],
  peCandles: OHLCBar[]
): CombinedSeriesResult {
  // Build deduplicated maps keyed by exact timestamp
  const ceMap = new Map<number, OHLCBar>();
  for (const c of ceCandles) {
    ceMap.set(c.timestamp, c);
  }

  const peMap = new Map<number, OHLCBar>();
  for (const p of peCandles) {
    peMap.set(p.timestamp, p);
  }

  const allTimestamps = new Set<number>([...ceMap.keys(), ...peMap.keys()]);
  const sortedTimestamps = Array.from(allTimestamps).sort((a, b) => a - b);

  const combined: CombinedOHLCBar[] = [];
  const ceOnlyTimestamps: number[] = [];
  const peOnlyTimestamps: number[] = [];

  for (const ts of sortedTimestamps) {
    const ce = ceMap.get(ts);
    const pe = peMap.get(ts);

    if (ce && pe) {
      combined.push({
        timestamp: ts,
        open: round2(ce.open + pe.open),
        high: round2(ce.high + pe.high),
        low: round2(ce.low + pe.low),
        close: round2(ce.close + pe.close),
        volume: (ce.volume ?? 0) + (pe.volume ?? 0),
        ceOpen: ce.open,
        ceHigh: ce.high,
        ceLow: ce.low,
        ceClose: ce.close,
        ceVolume: ce.volume ?? 0,
        peOpen: pe.open,
        peHigh: pe.high,
        peLow: pe.low,
        peClose: pe.close,
        peVolume: pe.volume ?? 0,
      });
    } else if (ce && !pe) {
      ceOnlyTimestamps.push(ts);
    } else if (!ce && pe) {
      peOnlyTimestamps.push(ts);
    }
  }

  const unionTotal = sortedTimestamps.length;
  const matchedCount = combined.length;
  const syncRatio = unionTotal === 0 ? 100 : round2((matchedCount / unionTotal) * 100);

  const syncReport: SyncReport = {
    ceTotal: ceMap.size,
    peTotal: peMap.size,
    matchedCount,
    ceOnlyCount: ceOnlyTimestamps.length,
    peOnlyCount: peOnlyTimestamps.length,
    ceOnlyTimestamps: ceOnlyTimestamps.slice(0, 100),
    peOnlyTimestamps: peOnlyTimestamps.slice(0, 100),
    syncRatio,
  };

  return { candles: combined, syncReport };
}
