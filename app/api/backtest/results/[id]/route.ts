import { NextResponse } from 'next/server';
import { getBacktestResult } from '@/lib/db-utils';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: idParam } = await params;
    const id = parseInt(idParam);

    if (isNaN(id)) {
      return NextResponse.json(
        { success: false, error: 'Invalid backtest ID' },
        { status: 400 }
      );
    }

    const result = getBacktestResult(id);

    if (!result) {
      return NextResponse.json(
        { success: false, error: 'Backtest not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      result,
    });
  } catch (error: any) {
    console.error('Error fetching backtest result:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
