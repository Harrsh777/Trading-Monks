import { NextResponse } from 'next/server';
import { getOptionCandles } from '@/lib/options/db';
import {
  getSupabaseOptionCandles,
  isSupabaseOptionsConfigured,
} from '@/lib/options/supabase-db';
import type { OptionType, Timeframe } from '@/lib/options/types';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const underlying = (searchParams.get('underlying') || 'NIFTY').toUpperCase();
    const expiryDate = searchParams.get('expiry');
    const strikeParam = searchParams.get('strike');
    const relativeStrikeParam = searchParams.get('relativeStrike');
    const typeParam = (searchParams.get('type') || 'CE').toUpperCase();
    const timeframe = (searchParams.get('timeframe') || '5m') as Timeframe;
    const date = searchParams.get('date') || null;
    const fromDate = searchParams.get('from') || null;
    const toDate = searchParams.get('to') || null;
    const warmupBars = Number(searchParams.get('warmupBars') || 0);
    const expiryFlag = (searchParams.get('expiryFlag') || 'WEEK').toUpperCase() === 'MONTH' ? 'MONTH' : 'WEEK';
    const expiryCode = Number(searchParams.get('expiryCode') || 1);

    const optionType: OptionType = typeParam === 'PE' ? 'PE' : 'CE';

    if (isSupabaseOptionsConfigured()) {
      const normalizedDate = !date || date === 'ALL' ? null : date;
      const numericStrike =
        strikeParam && Number.isFinite(Number(strikeParam)) ? Number(strikeParam) : undefined;
      const relativeStrike = relativeStrikeParam
        ? relativeStrikeParam.toUpperCase()
        : numericStrike === undefined
          ? 'ATM'
          : undefined;

      const candles = await getSupabaseOptionCandles({
        underlying,
        relativeStrike,
        strikePrice: numericStrike,
        optionType,
        timeframe,
        expiryFlag,
        expiryCode,
        date: normalizedDate,
        fromDate,
        toDate,
        warmupBars: Number.isFinite(warmupBars) ? warmupBars : 0,
      });

      return NextResponse.json({
        success: true,
        dataSource: 'supabase',
        underlying,
        expiryDate,
        relativeStrike: relativeStrike || null,
        strikePrice: numericStrike ?? candles[candles.length - 1]?.strikePrice ?? null,
        optionType,
        timeframe,
        date: normalizedDate,
        fromDate,
        toDate,
        count: candles.length,
        candles,
      });
    }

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
      dataSource: 'sqlite',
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
