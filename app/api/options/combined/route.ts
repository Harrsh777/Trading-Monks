import { NextResponse } from 'next/server';
import { combineOptionCandles } from '@/lib/options/combiner';
import { getOptionCandles } from '@/lib/options/db';
import {
  getSupabaseAvailableStrikesForDate,
  getSupabaseOptionCandles,
  isSupabaseOptionsConfigured,
} from '@/lib/options/supabase-db';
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

    if (isSupabaseOptionsConfigured()) {
      const ceNum = ceStrikeParam && Number.isFinite(Number(ceStrikeParam)) ? Number(ceStrikeParam) : undefined;
      const peNum = peStrikeParam && Number.isFinite(Number(peStrikeParam)) ? Number(peStrikeParam) : undefined;
      const ceRel = ceRelParam ? ceRelParam.toUpperCase() : ceNum === undefined ? 'ATM' : undefined;
      const peRel = peRelParam ? peRelParam.toUpperCase() : peNum === undefined ? 'ATM' : undefined;

      const [ceCandles, peCandles] = await Promise.all([
        getSupabaseOptionCandles({
          underlying,
          relativeStrike: ceRel,
          strikePrice: ceNum,
          optionType: 'CE',
          timeframe,
          expiryFlag,
          expiryCode,
          date: normalizedDate,
          fromDate,
          toDate,
          warmupBars: Number.isFinite(warmupBars) ? warmupBars : 0,
        }),
        getSupabaseOptionCandles({
          underlying,
          relativeStrike: peRel,
          strikePrice: peNum,
          optionType: 'PE',
          timeframe,
          expiryFlag,
          expiryCode,
          date: normalizedDate,
          fromDate,
          toDate,
          warmupBars: Number.isFinite(warmupBars) ? warmupBars : 0,
        }),
      ]);

      const { candles: combined, syncReport } = combineOptionCandles(ceCandles, peCandles);
      const lastCe = ceCandles[ceCandles.length - 1];
      const lastPe = peCandles[peCandles.length - 1];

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
        dataSource: 'supabase',
        underlying,
        expiryDate: expiryDate || normalizedDate || '',
        ceStrike: ceNum ?? lastCe?.strikePrice ?? 0,
        peStrike: peNum ?? lastPe?.strikePrice ?? 0,
        ceRelativeStrike: ceRel ?? null,
        peRelativeStrike: peRel ?? null,
        timeframe,
        date: normalizedDate,
        fromDate,
        toDate,
        spotLatest: lastCe?.spot ?? lastPe?.spot ?? null,
        ceIvLatest: lastCe?.iv ?? null,
        peIvLatest: lastPe?.iv ?? null,
        combined,
        ceCandles,
        peCandles,
        syncReport,
        availableStrikes,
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
