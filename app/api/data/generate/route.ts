import { NextResponse } from 'next/server';
import { generateTrendingData } from '@/lib/data-generator';
import { insertOHLCData } from '@/lib/db-utils';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { days = 7 } = body;

    // Generate data for the specified number of days
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    console.log(`Generating ${days} days of OHLC data...`);
    const candles = generateTrendingData(startDate, endDate, 'NIFTY');

    // Insert into database
    const count = insertOHLCData(candles);

    return NextResponse.json({
      success: true,
      message: `Successfully generated and stored ${count} candles`,
      count,
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
    });
  } catch (error: any) {
    console.error('Error generating data:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
