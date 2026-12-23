import { NextResponse } from 'next/server';
import { getOptionCandles } from '@/lib/options/db';
import type { OptionType, Timeframe } from '@/lib/options/types';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const underlying = (searchParams.get('underlying') || 'NIFTY').toUpperCase();
    const expiryDate = searchParams.get('expiry');
    const strikeParam = searchParams.get('strike');
    const typeParam = (searchParams.get('type') || 'CE').toUpperCase();
    const timeframe = (searchParams.get('timeframe') || '5m') as Timeframe;
    const date = searchParams.get('date') || null;

    if (!expiryDate || !strikeParam) {
      return NextResponse.json(
        { success: false, error: 'Query parameters "expiry" and "strike" are required.' },
        { status: 400 }
      );
    }

    const strikePrice = Number(strikeParam);
    if (!Number.isFinite(strikePrice)) {
      return NextResponse.json(
        { success: false, error: 'Invalid "strike" value.' },
        { status: 400 }
      );
    }

    const optionType: OptionType = typeParam === 'PE' ? 'PE' : 'CE';

    const candles = getOptionCandles({
      underlying,
      expiryDate,
      strikePrice,
      optionType,
      timeframe,
      date: date === 'ALL' ? null : date,
    });

    return NextResponse.json({
      success: true,
      underlying,
      expiryDate,
      strikePrice,
      optionType,
      timeframe,
      date: date === 'ALL' ? null : date,
      count: candles.length,
      candles,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch option candles';
    console.error('GET /api/options/candles error:', err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
