import { NextResponse } from 'next/server';
import { getDataCount, getDateRange } from '@/lib/db-utils';

export async function GET() {
  try {
    const symbol = 'NIFTY';
    const count = getDataCount(symbol);
    const dateRange = getDateRange(symbol);

    return NextResponse.json({
      success: true,
      symbol,
      count,
      dateRange: dateRange
        ? {
            startDate: dateRange.startDate.toISOString(),
            endDate: dateRange.endDate.toISOString(),
          }
        : null,
    });
  } catch (error: any) {
    console.error('Error fetching data info:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
