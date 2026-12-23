import { NextResponse } from 'next/server';
import { combineOptionCandles } from '@/lib/options/combiner';
import { getOptionCandles } from '@/lib/options/db';
import type { OptionsCombinedResponse, Timeframe } from '@/lib/options/types';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const underlying = (searchParams.get('underlying') || 'NIFTY').toUpperCase();
    const expiryDate = searchParams.get('expiry');
    const ceStrikeParam = searchParams.get('ceStrike');
    const peStrikeParam = searchParams.get('peStrike');
    const timeframe = (searchParams.get('timeframe') || '5m') as Timeframe;
    const date = searchParams.get('date') || null;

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

    const normalizedDate = !date || date === 'ALL' ? null : date;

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
