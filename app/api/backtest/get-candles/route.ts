import { NextResponse } from 'next/server';
import { getOHLCData } from '@/lib/db-utils';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { startDate, endDate } = body;

    if (!startDate || !endDate) {
      return NextResponse.json(
        { success: false, error: 'Start date and end date are required' },
        { status: 400 }
      );
    }

    // Fetch OHLC data
    const candles = getOHLCData(
      'NIFTY',
      new Date(startDate),
      new Date(endDate)
    );

    return NextResponse.json({
      success: true,
      candles: candles.map(c => ({
        timestamp: c.timestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      })),
      count: candles.length,
    });
  } catch (error: any) {
    console.error('Error fetching candles:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
