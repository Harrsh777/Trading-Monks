-- Trading Monks — Options Data & Backtesting Schema (PostgreSQL / Supabase)
-- Prefix: tm_ (isolated from existing tables in the same Supabase project)
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run.

CREATE TABLE IF NOT EXISTS public.tm_options_ohlc (
  id              BIGSERIAL PRIMARY KEY,
  underlying      TEXT NOT NULL DEFAULT 'NIFTY',
  expiry_flag     TEXT NOT NULL CHECK (expiry_flag IN ('WEEK', 'MONTH')),
  expiry_code     SMALLINT NOT NULL DEFAULT 1 CHECK (expiry_code IN (1, 2, 3)),
  expiry_date     DATE,
  relative_strike TEXT NOT NULL,              -- e.g. 'ATM', 'ATM+1', 'ATM-1' ... 'ATM+10', 'ATM-10'
  strike_price    NUMERIC(10, 2) NOT NULL,    -- actual numeric strike returned by Dhan
  option_type     TEXT NOT NULL CHECK (option_type IN ('CE', 'PE')),
  timeframe       TEXT NOT NULL CHECK (timeframe IN ('1m', '5m', '15m', '25m', '60m')),
  trade_date      DATE NOT NULL,              -- IST session date (YYYY-MM-DD)
  ts              BIGINT NOT NULL,            -- Unix epoch timestamp in SECONDS (exact candle start)
  open            NUMERIC(12, 4) NOT NULL,
  high            NUMERIC(12, 4) NOT NULL,
  low             NUMERIC(12, 4) NOT NULL,
  close           NUMERIC(12, 4) NOT NULL,
  volume          BIGINT NOT NULL DEFAULT 0,
  oi              BIGINT NOT NULL DEFAULT 0,
  iv              NUMERIC(10, 4),             -- Implied Volatility from Dhan rollingoption
  spot            NUMERIC(12, 4),             -- Underlying spot price at this candle
  is_expiry_day   BOOLEAN NOT NULL DEFAULT FALSE,
  source          TEXT NOT NULL DEFAULT 'dhan_rollingoption',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (underlying, expiry_flag, expiry_code, relative_strike, option_type, timeframe, ts)
);

-- Fast lookups for backtesting & combined strangle (CE + PE) synchronization
CREATE INDEX IF NOT EXISTS idx_tm_options_backtest_lookup
  ON public.tm_options_ohlc (underlying, timeframe, expiry_flag, relative_strike, option_type, trade_date, ts);

CREATE INDEX IF NOT EXISTS idx_tm_options_strike_lookup
  ON public.tm_options_ohlc (underlying, expiry_date, strike_price, option_type, timeframe, ts);

CREATE INDEX IF NOT EXISTS idx_tm_options_expiry_day
  ON public.tm_options_ohlc (underlying, timeframe, is_expiry_day, trade_date);

-- Optional NIFTY 50 Spot index candles (for trend/regime filters & proof charts)
CREATE TABLE IF NOT EXISTS public.tm_spot_ohlc (
  id          BIGSERIAL PRIMARY KEY,
  symbol      TEXT NOT NULL DEFAULT 'NIFTY',
  timeframe   TEXT NOT NULL CHECK (timeframe IN ('1m', '5m', '15m', '25m', '60m', '1d')),
  trade_date  DATE NOT NULL,
  ts          BIGINT NOT NULL,
  open        NUMERIC(12, 4) NOT NULL,
  high        NUMERIC(12, 4) NOT NULL,
  low         NUMERIC(12, 4) NOT NULL,
  close       NUMERIC(12, 4) NOT NULL,
  volume      BIGINT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (symbol, timeframe, ts)
);

CREATE INDEX IF NOT EXISTS idx_tm_spot_lookup
  ON public.tm_spot_ohlc (symbol, timeframe, trade_date, ts);

-- Tracks Dhan backfill progress so 3-year fetches are resumable & idempotent
CREATE TABLE IF NOT EXISTS public.tm_sync_log (
  id              BIGSERIAL PRIMARY KEY,
  underlying      TEXT NOT NULL DEFAULT 'NIFTY',
  expiry_flag     TEXT NOT NULL,
  expiry_code     SMALLINT NOT NULL DEFAULT 1,
  relative_strike TEXT NOT NULL,
  option_type     TEXT NOT NULL CHECK (option_type IN ('CE', 'PE')),
  timeframe       TEXT NOT NULL,
  trade_date      DATE NOT NULL,
  candles_count   INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL CHECK (status IN ('ok', 'empty', 'error')),
  error_message   TEXT,
  synced_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (underlying, expiry_flag, expiry_code, relative_strike, option_type, timeframe, trade_date)
);

-- Immutable proof record for every backtest run
CREATE TABLE IF NOT EXISTS public.tm_backtest_runs (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  TEXT NOT NULL,
  strategy_key          TEXT NOT NULL,        -- e.g. 'ema_cross', 'supertrend', 'bb_reversion', 'rsi_momentum', 'cci', 'dark50'
  indicator_config      JSONB NOT NULL,       -- exact indicator params (period, multiplier, source, levels)
  underlying            TEXT NOT NULL DEFAULT 'NIFTY',
  timeframe             TEXT NOT NULL,
  series_mode           TEXT NOT NULL CHECK (series_mode IN ('comb', 'ce', 'pe', 'spot')),
  ce_relative_strike    TEXT,
  pe_relative_strike    TEXT,
  expiry_days_only      BOOLEAN NOT NULL DEFAULT FALSE,
  from_date             DATE NOT NULL,
  to_date               DATE NOT NULL,
  initial_capital       NUMERIC(14, 2) NOT NULL DEFAULT 100000,
  lot_size              INTEGER NOT NULL DEFAULT 25,
  lots_per_trade        INTEGER NOT NULL DEFAULT 1,
  slippage_points       NUMERIC(10, 4) NOT NULL DEFAULT 0.5,
  brokerage_per_order   NUMERIC(10, 2) NOT NULL DEFAULT 20,
  -- Core proof metrics
  total_trades          INTEGER NOT NULL DEFAULT 0,
  winning_trades        INTEGER NOT NULL DEFAULT 0,
  losing_trades         INTEGER NOT NULL DEFAULT 0,
  win_rate_pct          NUMERIC(8, 4),
  gross_pnl             NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_costs           NUMERIC(14, 2) NOT NULL DEFAULT 0,
  net_pnl               NUMERIC(14, 2) NOT NULL DEFAULT 0,
  net_return_pct        NUMERIC(10, 4),
  profit_factor         NUMERIC(10, 4),
  expectancy_per_trade  NUMERIC(12, 4),
  avg_win               NUMERIC(12, 2),
  avg_loss              NUMERIC(12, 2),
  largest_win           NUMERIC(12, 2),
  largest_loss          NUMERIC(12, 2),
  max_drawdown          NUMERIC(14, 2),
  max_drawdown_pct      NUMERIC(10, 4),
  sharpe_ratio          NUMERIC(10, 4),
  sortino_ratio         NUMERIC(10, 4),
  max_consec_wins       INTEGER NOT NULL DEFAULT 0,
  max_consec_losses     INTEGER NOT NULL DEFAULT 0,
  notes                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Individual trade ledger (exact auditable proof of every signal & fill)
CREATE TABLE IF NOT EXISTS public.tm_backtest_trades (
  id                  BIGSERIAL PRIMARY KEY,
  run_id              UUID NOT NULL REFERENCES public.tm_backtest_runs(id) ON DELETE CASCADE,
  trade_date          DATE NOT NULL,
  direction           TEXT NOT NULL CHECK (direction IN ('LONG', 'SHORT')),
  entry_ts            BIGINT NOT NULL,
  exit_ts             BIGINT NOT NULL,
  entry_price         NUMERIC(12, 4) NOT NULL,
  exit_price          NUMERIC(12, 4) NOT NULL,
  ce_strike           NUMERIC(10, 2),
  pe_strike           NUMERIC(10, 2),
  ce_entry_price      NUMERIC(12, 4),
  ce_exit_price       NUMERIC(12, 4),
  pe_entry_price      NUMERIC(12, 4),
  pe_exit_price       NUMERIC(12, 4),
  quantity            INTEGER NOT NULL,
  gross_pnl           NUMERIC(14, 2) NOT NULL,
  slippage_cost       NUMERIC(12, 2) NOT NULL DEFAULT 0,
  charges_cost        NUMERIC(12, 2) NOT NULL DEFAULT 0,
  net_pnl             NUMERIC(14, 2) NOT NULL,
  pnl_pct             NUMERIC(10, 4),
  exit_reason         TEXT NOT NULL,          -- 'STOP_LOSS', 'TARGET', 'SIGNAL_EXIT', 'TRAILING_SL', 'EOD_EXIT'
  is_expiry_day       BOOLEAN NOT NULL DEFAULT FALSE,
  entry_indicators    JSONB,                  -- snapshot of indicator values at entry candle (proof!)
  exit_indicators     JSONB,                  -- snapshot of indicator values at exit candle (proof!)
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tm_trades_run
  ON public.tm_backtest_trades (run_id, entry_ts);

-- Security: Enable Row Level Security so anon/public cannot modify backtest/market tables.
-- Your server-side service_role key bypasses RLS automatically.
ALTER TABLE public.tm_options_ohlc    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tm_spot_ohlc       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tm_sync_log        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tm_backtest_runs   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tm_backtest_trades ENABLE ROW LEVEL SECURITY;

-- Explicit grants for service_role (needed on projects with restricted default privileges)
GRANT ALL PRIVILEGES ON TABLE
  public.tm_options_ohlc,
  public.tm_spot_ohlc,
  public.tm_sync_log,
  public.tm_backtest_runs,
  public.tm_backtest_trades
TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
