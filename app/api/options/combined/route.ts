import { NextResponse } from 'next/server';
import { combineOptionCandles } from '@/lib/options/combiner';
import { getOptionCandles } from '@/lib/options/db';
import {
  getSupabaseAvailableStrikesForDate,
  getSupabaseOptionCandles,
  isSupabaseOptionsConfigured,
} from '@/lib/options/supabase-db';
import {
  fetchUpstoxNiftyIntraday,
  fetchUpstoxOptionOnDemand,
  getUpstoxNiftySpotClose,
  isUpstoxOnDemandConfigured,
  resolveRelativeStrikeFromSpot,
} from '@/lib/options/upstox-on-demand';
import type { OptionsCombinedResponse, Timeframe } from '@/lib/options/types';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const underlying = (searchParams.get('underlying') || 'NIFTY').toUpperCase();
    const expiryDate = searchParams.get('expiry') || '';
    const ceStrikeParam = searchParams.get('ceStrike');
    const peStrikeParam = searchParams.get('peStrike');
    const ceRelParam = searchParams.get('ceRelativeStrike');
    const peRelParam = searchParams.get('peRelativeStrike');
    const timeframe = (searchParams.get('timeframe') || '5m') as Timeframe;
    const date = searchParams.get('date') || null;
    const fromDate = searchParams.get('from') || null;
    const toDate = searchParams.get('to') || null;
    const warmupBars = Number(searchParams.get('warmupBars') || 0);
    const expiryFlag = (searchParams.get('expiryFlag') || 'WEEK').toUpperCase() === 'MONTH' ? 'MONTH' : 'WEEK';
    const expiryCode = Number(searchParams.get('expiryCode') || 1);

    const normalizedDate = !date || date === 'ALL' ? null : date;

    if (isSupabaseOptionsConfigured() || isUpstoxOnDemandConfigured()) {
      const ceNum = ceStrikeParam && Number.isFinite(Number(ceStrikeParam)) ? Number(ceStrikeParam) : undefined;
      const peNum = peStrikeParam && Number.isFinite(Number(peStrikeParam)) ? Number(peStrikeParam) : undefined;
      const ceRel = ceRelParam ? ceRelParam.toUpperCase() : ceNum === undefined ? 'ATM' : undefined;
      const peRel = peRelParam ? peRelParam.toUpperCase() : peNum === undefined ? 'ATM' : undefined;

      // Try Supabase cache first when configured; gracefully fall through to Upstox live if DB is offline!
      let [ceCandles, peCandles] = isSupabaseOptionsConfigured()
        ? await Promise.all([
            getSupabaseOptionCandles({
              underlying,
              relativeStrike: ceRel,
              strikePrice: ceNum,
              optionType: 'CE',
              timeframe,
              expiryFlag,
              expiryCode,
              expiryDate: expiryDate || null,
              date: normalizedDate,
              fromDate,
              toDate,
              warmupBars: Number.isFinite(warmupBars) ? warmupBars : 0,
            }).catch(() => []),
            getSupabaseOptionCandles({
              underlying,
              relativeStrike: peRel,
              strikePrice: peNum,
              optionType: 'PE',
              timeframe,
              expiryFlag,
              expiryCode,
              expiryDate: expiryDate || null,
              date: normalizedDate,
              fromDate,
              toDate,
              warmupBars: Number.isFinite(warmupBars) ? warmupBars : 0,
            }).catch(() => []),
          ])
        : [[], []];

      // On-Demand Upstox Fetch + Non-Blocking Cache:
      // Works for BOTH Exact numeric strikes AND ATM±N relative strikes, AND supports
      // single-day OR full Session->Expiry multi-day range (fromDate..toDate) in 1 single API call!
      let fetchedLiveFromUpstox = false;
      let liveError: string | null = null;
      let resolvedCeNum = ceNum;
      let resolvedPeNum = peNum;
      let spotLatest: number | null = null;

      const rangeStart = fromDate || normalizedDate;
      const rangeEnd = toDate || normalizedDate;
      const isMultiDayRange = Boolean(fromDate && toDate && toDate > fromDate);

      // In "To Expiry" multi-day mode, Supabase often holds only 1-2 partial rolling days
      // for a given strike (e.g. Dhan rolling ATM rows). Check if Supabase actually covers
      // the requested range end; if not, fetch the full continuous contract from Upstox live.
      const ceLastDate = ceCandles.length > 0 ? ceCandles[ceCandles.length - 1].tradeDate || '' : '';
      const peLastDate = peCandles.length > 0 ? peCandles[peCandles.length - 1].tradeDate || '' : '';
      const needsCeUpstox =
        ceCandles.length === 0 || (isMultiDayRange && Boolean(toDate) && ceLastDate < (toDate as string));
      const needsPeUpstox =
        peCandles.length === 0 || (isMultiDayRange && Boolean(toDate) && peLastDate < (toDate as string));

      const niftyPromise =
        isUpstoxOnDemandConfigured() && rangeStart && rangeEnd && underlying === 'NIFTY'
          ? fetchUpstoxNiftyIntraday({
              timeframe,
              date: rangeStart,
              toDate: rangeEnd,
            })
              .then((r) => r.bars)
              .catch((err) => {
                console.warn('NIFTY spot fetch failed:', err instanceof Error ? err.message : err);
                return [];
              })
          : Promise.resolve([]);

      if (
        isUpstoxOnDemandConfigured() &&
        rangeStart &&
        rangeEnd &&
        expiryDate &&
        expiryDate >= rangeStart &&
        (needsCeUpstox || needsPeUpstox)
      ) {
        if (resolvedCeNum === undefined || resolvedPeNum === undefined) {
          const spot = await getUpstoxNiftySpotClose(rangeStart).catch(() => null);
          if (spot && spot > 0) {
            spotLatest = spot;
            if (resolvedCeNum === undefined) {
              resolvedCeNum = resolveRelativeStrikeFromSpot(spot, ceRel || 'ATM');
            }
            if (resolvedPeNum === undefined) {
              resolvedPeNum = resolveRelativeStrikeFromSpot(spot, peRel || 'ATM');
            }
          }
        }

        const [ceLive, peLive] = await Promise.all([
          needsCeUpstox && resolvedCeNum !== undefined
            ? fetchUpstoxOptionOnDemand({
                expiryDate,
                strikePrice: resolvedCeNum,
                optionType: 'CE',
                timeframe,
                date: rangeStart,
                toDate: rangeEnd,
              }).catch((e) => {
                liveError = e instanceof Error ? e.message : String(e);
                return null;
              })
            : Promise.resolve(null),
          needsPeUpstox && resolvedPeNum !== undefined
            ? fetchUpstoxOptionOnDemand({
                expiryDate,
                strikePrice: resolvedPeNum,
                optionType: 'PE',
                timeframe,
                date: rangeStart,
                toDate: rangeEnd,
              }).catch((e) => {
                if (!liveError) liveError = e instanceof Error ? e.message : String(e);
                return null;
              })
            : Promise.resolve(null),
        ]);
        if (ceLive && ceLive.bars.length > ceCandles.length) {
          ceCandles = ceLive.bars;
          fetchedLiveFromUpstox = true;
        }
        if (peLive && peLive.bars.length > peCandles.length) {
          peCandles = peLive.bars;
          fetchedLiveFromUpstox = true;
        }
      }

      const niftyCandles = await niftyPromise;
      const { candles: combined, syncReport } = combineOptionCandles(ceCandles, peCandles);
      const lastCe = ceCandles[ceCandles.length - 1];
      const lastPe = peCandles[peCandles.length - 1];
      const lastNifty = niftyCandles[niftyCandles.length - 1];

      let availableStrikes: number[] | undefined;
      if (combined.length === 0 && normalizedDate) {
        try {
          availableStrikes = await getSupabaseAvailableStrikesForDate(
            underlying,
            normalizedDate,
            timeframe
          );
        } catch {
          // non-fatal helper
        }
      }

      return NextResponse.json({
        success: true,
        dataSource: fetchedLiveFromUpstox ? 'upstox_ondemand' : 'supabase',
        underlying,
        expiryDate: expiryDate || normalizedDate || '',
        ceStrike: resolvedCeNum ?? lastCe?.strikePrice ?? 0,
        peStrike: resolvedPeNum ?? lastPe?.strikePrice ?? 0,
        ceRelativeStrike: ceRel ?? null,
        peRelativeStrike: peRel ?? null,
        timeframe,
        date: normalizedDate,
        fromDate,
        toDate,
        spotLatest: lastNifty?.close ?? lastCe?.spot ?? lastPe?.spot ?? spotLatest ?? null,
        ceIvLatest: lastCe?.iv ?? null,
        peIvLatest: lastPe?.iv ?? null,
        combined,
        ceCandles,
        peCandles,
        niftyCandles,
        syncReport,
        availableStrikes,
        liveError,
      });
    }

    if (!expiryDate || !ceStrikeParam || !peStrikeParam) {
      return NextResponse.json(
        {
          success: false,
          error: 'Query parameters "expiry", "ceStrike", and "peStrike" are required.',
        },
        { status: 400 }
      );
    }

    const ceStrike = Number(ceStrikeParam);
    const peStrike = Number(peStrikeParam);
    if (!Number.isFinite(ceStrike) || !Number.isFinite(peStrike)) {
      return NextResponse.json(
        { success: false, error: 'Invalid "ceStrike" or "peStrike" value.' },
        { status: 400 }
      );
    }

    const ceCandles = getOptionCandles({
      underlying,
      expiryDate,
      strikePrice: ceStrike,
      optionType: 'CE',
      timeframe,
      date: normalizedDate,
    });

    const peCandles = getOptionCandles({
      underlying,
      expiryDate,
      strikePrice: peStrike,
      optionType: 'PE',
      timeframe,
      date: normalizedDate,
    });

    const { candles: combined, syncReport } = combineOptionCandles(ceCandles, peCandles);

    const payload: OptionsCombinedResponse = {
      success: true,
      underlying,
      expiryDate,
      ceStrike,
      peStrike,
      timeframe,
      date: normalizedDate,
      combined,
      ceCandles,
      peCandles,
      syncReport,
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to build combined option candles';
    console.error('GET /api/options/combined error:', err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
