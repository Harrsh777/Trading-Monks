import db from '@/lib/db';
import type { OptionCandle, OptionType, Timeframe, OHLCBar } from './types';

let optionsSchemaInitialized = false;

export function ensureOptionsSchema() {
  if (optionsSchemaInitialized) return;

  db.exec(`
    CREATE TABLE IF NOT EXISTS options_ohlc (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      underlying TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      strike_price REAL NOT NULL,
      option_type TEXT NOT NULL CHECK(option_type IN ('CE', 'PE')),
      timeframe TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      open REAL NOT NULL,
      high REAL NOT NULL,
      low REAL NOT NULL,
      close REAL NOT NULL,
      volume INTEGER NOT NULL DEFAULT 0,
      oi INTEGER NOT NULL DEFAULT 0,
      UNIQUE(underlying, expiry_date, strike_price, option_type, timeframe, timestamp)
    );

    CREATE INDEX IF NOT EXISTS idx_options_lookup
      ON options_ohlc(underlying, expiry_date, strike_price, option_type, timeframe, timestamp);

    CREATE INDEX IF NOT EXISTS idx_options_expiry_tf
      ON options_ohlc(underlying, expiry_date, timeframe, timestamp);
  `);

  optionsSchemaInitialized = true;
}

// Initialize immediately on import
ensureOptionsSchema();

export function upsertOptionCandles(candles: OptionCandle[]): number {
  ensureOptionsSchema();
  if (candles.length === 0) return 0;

  const stmt = db.prepare(`
    INSERT OR REPLACE INTO options_ohlc (
      underlying, expiry_date, strike_price, option_type, timeframe,
      timestamp, open, high, low, close, volume, oi
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction((rows: OptionCandle[]) => {
    for (const c of rows) {
      stmt.run(
        c.underlying.toUpperCase(),
        c.expiryDate,
        c.strikePrice,
        c.optionType,
        c.timeframe,
        c.timestamp,
        c.open,
        c.high,
        c.low,
        c.close,
        c.volume ?? 0,
        c.oi ?? 0
      );
    }
  });

  tx(candles);
  return candles.length;
}

export function clearOptionsData(underlying?: string, expiryDate?: string) {
  ensureOptionsSchema();
  if (underlying && expiryDate) {
    db.prepare('DELETE FROM options_ohlc WHERE underlying = ? AND expiry_date = ?').run(
      underlying.toUpperCase(),
      expiryDate
    );
  } else if (underlying) {
    db.prepare('DELETE FROM options_ohlc WHERE underlying = ?').run(underlying.toUpperCase());
  } else {
    db.prepare('DELETE FROM options_ohlc').run();
  }
}

export function getTotalOptionCandles(): number {
  ensureOptionsSchema();
  const row = db.prepare('SELECT COUNT(*) as count FROM options_ohlc').get() as { count: number };
  return row.count;
}

export function getAvailableUnderlyings(): string[] {
  ensureOptionsSchema();
  const rows = db
    .prepare('SELECT DISTINCT underlying FROM options_ohlc ORDER BY underlying ASC')
    .all() as { underlying: string }[];
  return rows.map((r) => r.underlying);
}

export function getAvailableExpiries(underlying: string): string[] {
  ensureOptionsSchema();
  const rows = db
    .prepare(
      'SELECT DISTINCT expiry_date FROM options_ohlc WHERE underlying = ? ORDER BY expiry_date ASC'
    )
    .all(underlying.toUpperCase()) as { expiry_date: string }[];
  return rows.map((r) => r.expiry_date);
}

export function getAvailableTimeframes(underlying: string, expiryDate?: string): Timeframe[] {
  ensureOptionsSchema();
  if (expiryDate) {
    const rows = db
      .prepare(
        'SELECT DISTINCT timeframe FROM options_ohlc WHERE underlying = ? AND expiry_date = ? ORDER BY timeframe ASC'
      )
      .all(underlying.toUpperCase(), expiryDate) as { timeframe: Timeframe }[];
    return rows.map((r) => r.timeframe);
  }
  const rows = db
    .prepare(
      'SELECT DISTINCT timeframe FROM options_ohlc WHERE underlying = ? ORDER BY timeframe ASC'
    )
    .all(underlying.toUpperCase()) as { timeframe: Timeframe }[];
  return rows.map((r) => r.timeframe);
}

export function getAvailableStrikes(
  underlying: string,
  expiryDate: string,
  timeframe?: Timeframe
): number[] {
  ensureOptionsSchema();
  if (timeframe) {
    const rows = db
      .prepare(
        `SELECT DISTINCT strike_price FROM options_ohlc
         WHERE underlying = ? AND expiry_date = ? AND timeframe = ?
         ORDER BY strike_price ASC`
      )
      .all(underlying.toUpperCase(), expiryDate, timeframe) as { strike_price: number }[];
    return rows.map((r) => r.strike_price);
  }
  const rows = db
    .prepare(
      `SELECT DISTINCT strike_price FROM options_ohlc
       WHERE underlying = ? AND expiry_date = ?
       ORDER BY strike_price ASC`
    )
    .all(underlying.toUpperCase(), expiryDate) as { strike_price: number }[];
  return rows.map((r) => r.strike_price);
}

/**
 * Returns sorted YYYY-MM-DD session dates (IST, UTC+05:30) that have data.
 */
export function getAvailableDates(
  underlying: string,
  expiryDate: string,
  timeframe: Timeframe
): string[] {
  ensureOptionsSchema();
  const rows = db
    .prepare(
      `SELECT DISTINCT date(timestamp + 19800, 'unixepoch') as session_date
       FROM options_ohlc
       WHERE underlying = ? AND expiry_date = ? AND timeframe = ?
       ORDER BY session_date ASC`
    )
    .all(underlying.toUpperCase(), expiryDate, timeframe) as { session_date: string }[];
  return rows.map((r) => r.session_date);
}

/**
 * Converts a YYYY-MM-DD date string (IST market day) to [startTs, endTs] in Unix epoch seconds.
 */
export function istDateToEpochRange(dateStr: string): { startTs: number; endTs: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  // Start of IST day 00:00:00 IST = UTC - 05:30
  const startUtcMs = Date.UTC(y, m - 1, d, 0, 0, 0) - 5.5 * 3600 * 1000;
  const endUtcMs = startUtcMs + 24 * 3600 * 1000 - 1000;
  return {
    startTs: Math.floor(startUtcMs / 1000),
    endTs: Math.floor(endUtcMs / 1000),
  };
}

export interface GetOptionCandlesParams {
  underlying: string;
  expiryDate: string;
  strikePrice: number;
  optionType: OptionType;
  timeframe: Timeframe;
  date?: string | null; // YYYY-MM-DD IST
  startTs?: number;
  endTs?: number;
}

export function getOptionCandles(params: GetOptionCandlesParams): OHLCBar[] {
  ensureOptionsSchema();

  let startTs = params.startTs;
  let endTs = params.endTs;
  if (params.date) {
    const range = istDateToEpochRange(params.date);
    startTs = range.startTs;
    endTs = range.endTs;
  }

  let sql = `
    SELECT timestamp, open, high, low, close, volume
    FROM options_ohlc
    WHERE underlying = ?
      AND expiry_date = ?
      AND strike_price = ?
      AND option_type = ?
      AND timeframe = ?
  `;
  const args: (string | number)[] = [
    params.underlying.toUpperCase(),
    params.expiryDate,
    params.strikePrice,
    params.optionType,
    params.timeframe,
  ];

  if (typeof startTs === 'number') {
    sql += ' AND timestamp >= ?';
    args.push(startTs);
  }
  if (typeof endTs === 'number') {
    sql += ' AND timestamp <= ?';
    args.push(endTs);
  }

  sql += ' ORDER BY timestamp ASC';

  const rows = db.prepare(sql).all(...args) as OHLCBar[];
  return rows;
}
