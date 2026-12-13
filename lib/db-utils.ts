import db from './db';
import { OHLCCandle } from './data-generator';

// Insert OHLC data
export function insertOHLCData(candles: OHLCCandle[]) {
  const insert = db.prepare(`
    INSERT OR REPLACE INTO ohlc_data (timestamp, symbol, expiry_date, open, high, low, close, volume)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertMany = db.transaction((candles: OHLCCandle[]) => {
    for (const candle of candles) {
      insert.run(
        candle.timestamp,
        candle.symbol,
        candle.expiryDate || null,
        candle.open,
        candle.high,
        candle.low,
        candle.close,
        candle.volume
      );
    }
  });

  insertMany(candles);
  return candles.length;
}

// Get OHLC data for a date range
export function getOHLCData(
  symbol: string,
  startDate: Date,
  endDate: Date
): OHLCCandle[] {
  const stmt = db.prepare(`
    SELECT * FROM ohlc_data
    WHERE symbol = ? AND timestamp >= ? AND timestamp <= ?
    ORDER BY timestamp ASC
  `);

  const rows = stmt.all(symbol, startDate.getTime(), endDate.getTime()) as any[];

  return rows.map((row) => ({
    timestamp: row.timestamp,
    symbol: row.symbol,
    expiryDate: row.expiry_date,
    open: row.open,
    high: row.high,
    low: row.low,
    close: row.close,
    volume: row.volume,
  }));
}

// Get data count
export function getDataCount(symbol: string): number {
  const stmt = db.prepare(`
    SELECT COUNT(*) as count FROM ohlc_data WHERE symbol = ?
  `);
  const result = stmt.get(symbol) as { count: number };
  return result.count;
}

// Get date range of available data
export function getDateRange(symbol: string): { startDate: Date; endDate: Date } | null {
  const stmt = db.prepare(`
    SELECT MIN(timestamp) as min_ts, MAX(timestamp) as max_ts
    FROM ohlc_data
    WHERE symbol = ?
  `);
  const result = stmt.get(symbol) as { min_ts: number; max_ts: number };

  if (!result.min_ts || !result.max_ts) return null;

  return {
    startDate: new Date(result.min_ts),
    endDate: new Date(result.max_ts),
  };
}

// Clear all data
export function clearAllData() {
  db.prepare('DELETE FROM ohlc_data').run();
  db.prepare('DELETE FROM backtest_results').run();
  db.prepare('DELETE FROM trades').run();
}

// Save backtest result
export interface BacktestResult {
  strategyName: string;
  dateFrom: string;
  dateTo: string;
  timeframe: string;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  totalPnl: number;
  maxDrawdown: number;
  sharpeRatio: number | null;
  metadata?: any;
}

export interface Trade {
  backtestId?: number;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  pnl: number;
  pnlPercentage: number;
  signalType: string;
}

export function saveBacktestResult(result: BacktestResult, trades: Trade[]): number {
  // Insert backtest result
  const insertResult = db.prepare(`
    INSERT INTO backtest_results (
      created_at, strategy_name, date_from, date_to, timeframe,
      total_trades, winning_trades, losing_trades, win_rate,
      total_pnl, max_drawdown, sharpe_ratio, metadata
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const info = insertResult.run(
    Date.now(),
    result.strategyName,
    result.dateFrom,
    result.dateTo,
    result.timeframe,
    result.totalTrades,
    result.winningTrades,
    result.losingTrades,
    result.winRate,
    result.totalPnl,
    result.maxDrawdown,
    result.sharpeRatio,
    result.metadata ? JSON.stringify(result.metadata) : null
  );

  const backtestId = info.lastInsertRowid as number;

  // Insert trades
  if (trades.length > 0) {
    const insertTrade = db.prepare(`
      INSERT INTO trades (
        backtest_id, entry_time, exit_time, entry_price, exit_price,
        quantity, pnl, pnl_percentage, signal_type
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertMany = db.transaction((trades: Trade[]) => {
      for (const trade of trades) {
        insertTrade.run(
          backtestId,
          trade.entryTime,
          trade.exitTime,
          trade.entryPrice,
          trade.exitPrice,
          trade.quantity,
          trade.pnl,
          trade.pnlPercentage,
          trade.signalType
        );
      }
    });

    insertMany(trades);
  }

  return backtestId;
}

// Get backtest result by ID
export function getBacktestResult(id: number) {
  const result = db
    .prepare('SELECT * FROM backtest_results WHERE id = ?')
    .get(id) as any;

  if (!result) return null;

  const trades = db
    .prepare('SELECT * FROM trades WHERE backtest_id = ? ORDER BY entry_time ASC')
    .all(id) as any[];

  return {
    ...result,
    metadata: result.metadata ? JSON.parse(result.metadata) : null,
    trades: trades.map((t) => ({
      id: t.id,
      backtestId: t.backtest_id,
      entryTime: t.entry_time,
      exitTime: t.exit_time,
      entryPrice: t.entry_price,
      exitPrice: t.exit_price,
      quantity: t.quantity,
      pnl: t.pnl,
      pnlPercentage: t.pnl_percentage,
      signalType: t.signal_type,
    })),
  };
}

// Get all backtest results
export function getAllBacktestResults() {
  const results = db
    .prepare('SELECT * FROM backtest_results ORDER BY created_at DESC')
    .all() as any[];

  return results.map((r) => ({
    ...r,
    metadata: r.metadata ? JSON.parse(r.metadata) : null,
  }));
}
