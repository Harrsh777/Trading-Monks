import { NextResponse } from 'next/server';
import { getOHLCData } from '@/lib/db-utils';
import { runBacktest, BacktestConfig } from '@/lib/backtesting-engine';
import { saveBacktestResult } from '@/lib/db-utils';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      startDate,
      endDate,
      strategy = 'simple-momentum',
      initialCapital = 100000,
      riskPerTrade = 2,
      stopLossPercent = 1.5,
      targetPercent = 3,
    } = body;

    // Validate inputs
    if (!startDate || !endDate) {
      return NextResponse.json(
        { success: false, error: 'Start date and end date are required' },
        { status: 400 }
      );
    }

    console.log('Running backtest...');
    console.log('Date range:', startDate, 'to', endDate);
    console.log('Strategy:', strategy);

    // Fetch OHLC data
    const candles = getOHLCData(
      'NIFTY',
      new Date(startDate),
      new Date(endDate)
    );

    if (candles.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'No data available for the selected date range. Please generate data first.',
        },
        { status: 400 }
      );
    }

    console.log(`Loaded ${candles.length} candles`);

    // Configure backtest
    const config: BacktestConfig = {
      initialCapital,
      strategy: strategy as any,
      riskPerTrade,
      stopLossPercent,
      targetPercent,
    };

    // Run backtest
    const result = runBacktest(candles, config);

    // Save results to database
    const backtestId = saveBacktestResult(
      {
        strategyName: strategy,
        dateFrom: startDate,
        dateTo: endDate,
        timeframe: '5m',
        totalTrades: result.metrics.totalTrades,
        winningTrades: result.metrics.winningTrades,
        losingTrades: result.metrics.losingTrades,
        winRate: result.metrics.winRate,
        totalPnl: result.metrics.totalPnl,
        maxDrawdown: result.metrics.maxDrawdown,
        sharpeRatio: result.metrics.sharpeRatio,
        metadata: {
          profitFactor: result.metrics.profitFactor,
          avgWin: result.metrics.avgWin,
          avgLoss: result.metrics.avgLoss,
          largestWin: result.metrics.largestWin,
          largestLoss: result.metrics.largestLoss,
          consecutiveWins: result.metrics.consecutiveWins,
          consecutiveLosses: result.metrics.consecutiveLosses,
          totalPnlPercent: result.metrics.totalPnlPercent,
          maxDrawdownPercent: result.metrics.maxDrawdownPercent,
          equityCurve: result.metrics.equityCurve,
        },
      },
      result.trades
    );

    console.log(`Backtest completed. ID: ${backtestId}`);

    return NextResponse.json({
      success: true,
      backtestId,
      metrics: result.metrics,
      tradesCount: result.trades.length,
    });
  } catch (error: any) {
    console.error('Error running backtest:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
