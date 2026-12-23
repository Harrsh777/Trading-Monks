import { NextResponse } from 'next/server';
import { clearOptionsData, upsertOptionCandles } from '@/lib/options/db';
import { getOptionsProvider } from '@/lib/options/provider';
import type { Timeframe } from '@/lib/options/types';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const underlying = String(body.underlying || 'NIFTY').toUpperCase();
    const reset = Boolean(body.reset);
    const requestedTimeframes: Timeframe[] = Array.isArray(body.timeframes) && body.timeframes.length > 0
      ? body.timeframes
      : ['5m', '15m'];

    const provider = getOptionsProvider();

    if (reset) {
      clearOptionsData(underlying);
    }

    const expiries = await provider.fetchExpiries(underlying);
    const targetExpiries = body.expiry ? [String(body.expiry)] : expiries;

    let insertedTotal = 0;
    const summary: { expiryDate: string; timeframe: Timeframe; candles: number }[] = [];

    for (const expiryDate of targetExpiries) {
      for (const tf of requestedTimeframes) {
        const days =
          typeof body.days === 'number'
            ? body.days
            : tf === '1m'
              ? 2
              : tf === '15m'
                ? 8
                : 5;

        const candles = await provider.fetchOptionChainCandles({
          underlying,
          expiryDate,
          timeframe: tf,
          days,
        });

        const count = upsertOptionCandles(candles);
        insertedTotal += count;
        summary.push({ expiryDate, timeframe: tf, candles: count });
      }
    }

    return NextResponse.json({
      success: true,
      providerMode: provider.mode,
      underlying,
      expiries: targetExpiries,
      timeframes: requestedTimeframes,
      insertedTotal,
      summary,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to seed/sync options data';
    console.error('POST /api/options/seed error:', err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
