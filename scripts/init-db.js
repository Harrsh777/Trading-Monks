// Simple database initialization script
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'trading_monks.db');

// Ensure data directory exists
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
  console.log('✅ Created data directory');
}

// Initialize database connection
const db = new Database(DB_PATH);

// Enable WAL mode for better performance
db.pragma('journal_mode = WAL');

console.log('🗄️  Initializing database...');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS ohlc_data (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp INTEGER NOT NULL,
    symbol TEXT NOT NULL,
    expiry_date TEXT,
    open REAL NOT NULL,
    high REAL NOT NULL,
    low REAL NOT NULL,
    close REAL NOT NULL,
    volume INTEGER NOT NULL,
    UNIQUE(timestamp, symbol)
  )
`);

console.log('✅ Created ohlc_data table');

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_timestamp ON ohlc_data(timestamp);
  CREATE INDEX IF NOT EXISTS idx_symbol_timestamp ON ohlc_data(symbol, timestamp);
`);

console.log('✅ Created indexes');

db.exec(`
  CREATE TABLE IF NOT EXISTS backtest_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at INTEGER NOT NULL,
    strategy_name TEXT NOT NULL,
    date_from TEXT NOT NULL,
    date_to TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    total_trades INTEGER NOT NULL,
    winning_trades INTEGER NOT NULL,
    losing_trades INTEGER NOT NULL,
    win_rate REAL NOT NULL,
    total_pnl REAL NOT NULL,
    max_drawdown REAL NOT NULL,
    sharpe_ratio REAL,
    metadata TEXT
  )
`);

console.log('✅ Created backtest_results table');

db.exec(`
  CREATE TABLE IF NOT EXISTS trades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    backtest_id INTEGER NOT NULL,
    entry_time INTEGER NOT NULL,
    exit_time INTEGER NOT NULL,
    entry_price REAL NOT NULL,
    exit_price REAL NOT NULL,
    quantity INTEGER NOT NULL,
    pnl REAL NOT NULL,
    pnl_percentage REAL NOT NULL,
    signal_type TEXT NOT NULL,
    FOREIGN KEY (backtest_id) REFERENCES backtest_results(id)
  )
`);

console.log('✅ Created trades table');

db.close();

console.log('🎉 Database initialized successfully at:', DB_PATH);
