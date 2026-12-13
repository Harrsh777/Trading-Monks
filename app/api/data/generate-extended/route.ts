import { NextResponse } from 'next/server';
import { generateTrendingData } from '@/lib/data-generator';
import { insertOHLCData } from '@/lib/db-utils';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { days = 3 } = body;

    // Generate data for the specified number of days
    const endDate = new Date();
    endDate.setHours(15, 30, 0, 0); // End at market close

    const startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - days);
    startDate.setHours(9, 15, 0, 0); // Start at market open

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
