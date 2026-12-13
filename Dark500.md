Trading Monks - Historical Nifty Data & Backtesting System

## 1. Project Overview

Trading Monks wants to build a comprehensive backtesting platform that acquires **three years** of historical Nifty options expiry market data, recorded at **1-minute or 5-minute intervals**.

**Data Source**: Dhan API (https://docs.dhanhq.co/api/v2/)
- Option Chain API: `/api/v2/option-chain/get-expiry-list`
- Historical Data API: Provides OHLC, volume, and other market metrics

The dataset should include OHLC (Open, High, Low, Close), volume, price movements, and other relevant market information for Nifty options expiry.

The primary objective is to use this historical data to backtest their existing trading strategies and indicators (like Dark Bond 500), rather than develop a model to predict future market movements.

2. What Does Trading Monks Want to Achieve?

Trading Monks has developed proprietary trading indicators, including Dark Bond 500, which generate trading signals based on market conditions.

These indicators help identify:

- When to BUY (entry points).
- When to SELL (exit points).
- Where to place Stop Loss.
- Where to book profits.
- Potential market reversals.
- Support and resistance levels.

Trading Monks wants to evaluate how accurately and consistently these indicators would have performed against actual historical market data.

 3. How Will Backtesting Work?

The process will involve the following steps:

1. Historical Data Collection: Collect five years of Nifty expiry data at 1-minute or 5-minute intervals.
2. Indicator Execution: Apply existing Trading Monks indicators to historical market data.
3. Signal Generation: Identify historical BUY, SELL, Stop Loss and Target signals.
4. Trade Simulation: Simulate trades based on generated signals and calculate hypothetical profits and losses.
5. Performance Analysis: Evaluate win rates, total returns, maximum drawdown, average profits and other performance metrics.

4. Example of Backtesting

Suppose Nifty was trading at 24,500 on a particular expiry day.
Their existing indicator generates the following signals:

- BUY signal at 10:15 AM – 24,500.
- SELL signal at 10:30 AM – 24,560.

The hypothetical profit would be 60 points per unit, excluding brokerage, slippage and other transaction costs.

This process would be repeated across thousands of historical market candles to evaluate the indicator's performance over different market conditions.

5. Expected Outcome

Trading Monks ultimately wants to understand:
- Whether their indicators generate consistently profitable signals.
- How many trades were profitable versus loss-making.
- Whether their strategies perform better on expiry days.
- Which market conditions result in losses.
- What their maximum drawdown and consecutive losing streaks look like.
- Whether their strategies remain profitable across five years of historical data.

In simple terms: Trading Monks wants a reliable three-year historical Nifty dataset to run its existing trading indicators against past market conditions, simulate trades and objectively measure the historical performance and reliability of its strategies.

---

## 6. Technical Architecture & Implementation Plan

### A. System Components

#### **Backend Data Pipeline (Python/Node.js)**
1. **Dhan API Integration Module**
   - Authentication & API key management
   - Rate limiting handler (Dhan API limits: check documentation)
   - Expiry date fetcher (`/api/v2/option-chain/get-expiry-list`)
   - Historical data fetcher for each expiry
   - Data validation & error handling

2. **Data Storage Layer**
   - Database: PostgreSQL or MongoDB for time-series data
   - Alternative: TimescaleDB (optimized for time-series)
   - Schema: `timestamp, symbol, expiry_date, open, high, low, close, volume, oi (open interest)`
   - Indexing: on timestamp, expiry_date for fast queries

3. **Data Processing Pipeline**
   - ETL (Extract, Transform, Load) workflow
   - Data cleaning: handle missing candles, outliers
   - Resampling: convert to 1-min or 5-min intervals if needed
   - Data normalization and validation

#### **Backtesting Engine (Core Logic)**
1. **Strategy Executor**
   - Load Dark Bond 500 and other indicator logic
   - Process historical candles sequentially (avoid look-ahead bias)
   - Generate BUY/SELL/STOP_LOSS signals
   - Execute simulated trades

2. **Position Manager**
   - Track open positions
   - Calculate P&L (Profit & Loss)
   - Apply slippage and brokerage fees
   - Risk management: Stop loss, Target, Trailing stop

3. **Performance Analyzer**
   - Win rate calculation
   - Maximum drawdown
   - Sharpe ratio, Sortino ratio
   - Consecutive wins/losses
   - Equity curve generation
   - Per-expiry performance breakdown

#### **Frontend Dashboard (Next.js/React)**
1. **Data Upload & Configuration**
   - Date range selector (last 3 years)
   - Timeframe selection (1-min, 5-min)
   - Strategy parameter inputs

2. **Backtest Results Visualization**
   - Equity curve chart (using Chart.js or Recharts)
   - Trade log table with entry/exit prices
   - Performance metrics dashboard
   - Drawdown visualization
   - Win/Loss distribution charts

3. **Real-time Backtest Progress**
   - WebSocket or Server-Sent Events for live updates
   - Progress bar showing candles processed
   - Estimated time remaining

---

### B. Technology Stack Recommendation

| Component | Technology | Why? |
|-----------|-----------|------|
| **Data Fetching** | Python (aiohttp) or Node.js (axios) | Async API calls, easy rate limiting |
| **Database** | PostgreSQL + TimescaleDB | Time-series optimization, SQL queries |
| **Backend API** | Node.js (Express) or Python (FastAPI) | RESTful API for frontend |
| **Queue System** | Bull (Node.js) or Celery (Python) | Background jobs for data fetching |
| **Frontend** | Next.js (already in use) | Server-side rendering, React ecosystem |
| **Charts** | Recharts or Plotly | Interactive financial charts |
| **State Management** | Zustand or React Context | Simple, effective state management |

---

### C. Data Flow Architecture

```
┌─────────────────┐
│   Dhan API      │
│  (Data Source)  │
└────────┬────────┘
         │
         │ 1. Fetch Expiry Dates
         │ 2. Fetch Historical OHLC
         ▼
┌─────────────────────┐
│  Data Pipeline      │
│  (Python/Node.js)   │
│  - API Handler      │
│  - Data Validator   │
│  - ETL Process      │
└─────────┬───────────┘
          │
          │ Store Clean Data
          ▼
┌─────────────────────┐
│   Database          │
│  (PostgreSQL +      │
│   TimescaleDB)      │
└─────────┬───────────┘
          │
          │ Query Historical Data
          ▼
┌─────────────────────┐
│ Backtesting Engine  │
│  - Strategy Logic   │
│  - Signal Generator │
│  - Trade Simulator  │
│  - P&L Calculator   │
└─────────┬───────────┘
          │
          │ Results & Metrics
          ▼
┌─────────────────────┐
│  REST API           │
│  (Express/FastAPI)  │
└─────────┬───────────┘
          │
          │ JSON Response
          ▼
┌─────────────────────┐
│  Next.js Frontend   │
│  - Dashboard        │
│  - Charts           │
│  - Trade Logs       │
│  - Metrics Display  │
└─────────────────────┘
```

---

### D. Implementation Phases

#### **Phase 1: Data Acquisition (Week 1-2)**
- [ ] Set up Dhan API credentials
- [ ] Build expiry date fetcher
- [ ] Build historical OHLC data fetcher
- [ ] Implement rate limiting & error handling
- [ ] Store data in database
- [ ] Verify data completeness (3 years worth)

#### **Phase 2: Database & Data Pipeline (Week 2-3)**
- [ ] Set up PostgreSQL with TimescaleDB
- [ ] Design schema for time-series data
- [ ] Build ETL pipeline
- [ ] Implement data validation logic
- [ ] Create data quality reports

#### **Phase 3: Backtesting Engine Core (Week 3-5)**
- [ ] Implement strategy loader (Dark Bond 500 logic)
- [ ] Build candle-by-candle executor (no look-ahead bias)
- [ ] Implement signal generator (BUY/SELL/STOP_LOSS)
- [ ] Build position manager
- [ ] Calculate P&L with slippage & brokerage

#### **Phase 4: Performance Analytics (Week 5-6)**
- [ ] Build metrics calculator (win rate, drawdown, Sharpe)
- [ ] Generate equity curve
- [ ] Create trade log export (CSV)
- [ ] Per-expiry performance breakdown

#### **Phase 5: Frontend Dashboard (Week 6-8)**
- [ ] Build backtest configuration UI
- [ ] Create results dashboard
- [ ] Integrate charts (equity curve, drawdown)
- [ ] Add trade log table
- [ ] Implement real-time progress tracking

#### **Phase 6: Testing & Optimization (Week 8-9)**
- [ ] Test with sample strategies
- [ ] Validate results against manual calculations
- [ ] Optimize query performance
- [ ] Add caching for repeated backtests

---

### E. Key Considerations

#### **Data Quality**
- Handle missing candles (market holidays, trading halts)
- Validate OHLC relationships: `Low <= Open, Close <= High`
- Check for data gaps and fill/flag them

#### **Backtesting Pitfalls to Avoid**
1. **Look-ahead Bias**: Never use future data to make past decisions
2. **Survivorship Bias**: Include expired contracts that existed historically
3. **Slippage**: Real trades don't execute at exact close prices
4. **Brokerage & Fees**: Include transaction costs in P&L
5. **Overfitting**: Don't optimize parameters based on backtest results alone

#### **Dhan API Specific Considerations**
- **Rate Limits**: Check Dhan's API rate limits and implement throttling
- **Data Availability**: Verify how far back historical data is available
- **Options Specific**: Ensure you're fetching the correct Nifty options chain (CE/PE)
- **Data Granularity**: Confirm 1-min data availability (5-min might be more reliable)

---

## 7. Where to Start?

### **Immediate Next Steps**

1. **Get Dhan API Access** ✅
   - Sign up for Dhan API access
   - Get API credentials (Client ID, Access Token)
   - Read Dhan API documentation thoroughly

2. **Proof of Concept - Data Fetching** (Day 1-3)
   - Write a simple Python/Node.js script to:
     - Authenticate with Dhan API
     - Fetch expiry dates for Nifty options
     - Fetch 1 day of historical 5-min OHLC data
     - Print/save to CSV
   - **Goal**: Verify data availability and format

3. **Database Setup** (Day 4-5)
   - Install PostgreSQL + TimescaleDB (or use SQLite for prototyping)
   - Create schema for OHLC data
   - Write a script to insert fetched data
   - **Goal**: Store and retrieve data successfully

4. **Simple Backtesting Logic** (Day 6-10)
   - Implement a simple strategy (e.g., "Buy at 9:30 AM, Sell at 3:00 PM")
   - Load data from database
   - Simulate trades
   - Calculate P&L
   - **Goal**: End-to-end proof of concept

5. **Integrate Dark Bond 500 Strategy** (Week 2-3)
   - Get the actual Dark Bond 500 indicator logic
   - Implement in backtesting engine
   - Test on sample data
   - **Goal**: Real strategy running on real data

---

## 8. What to Build?

### **Minimum Viable Product (MVP)**

A web application with:

1. **Data Management Dashboard**
   - Button: "Fetch Historical Data" (triggers background job)
   - Progress: "Fetching data... 45% complete"
   - Status: "Data available from 2022-01-01 to 2024-12-31"

2. **Backtest Configuration Page**
   - Date range picker
   - Timeframe selector (1-min, 5-min)
   - Strategy selector (Dark Bond 500, Strategy 2, etc.)
   - Parameter inputs (if strategy has configurable params)
   - Button: "Run Backtest"

3. **Results Dashboard**
   - **Summary Metrics Card**
     - Total Trades: 1,247
     - Win Rate: 62.3%
     - Total Profit: ₹1,24,500
     - Max Drawdown: -18.2%
     - Sharpe Ratio: 1.45
   
   - **Equity Curve Chart** (line chart showing account value over time)
   
   - **Drawdown Chart** (shows worst losing streaks)
   
   - **Trade Log Table** (sortable, filterable)
     - Date/Time
     - Entry Price
     - Exit Price
     - P&L
     - Duration
     - Signal Type (BUY/SELL)

4. **Export Functionality**
   - Download trade log as CSV
   - Download performance report as PDF

---

## 9. Sample Backtest Output

```
=================================================
BACKTEST RESULTS - Dark Bond 500
=================================================
Period: 2022-01-01 to 2024-12-31 (3 years)
Timeframe: 5-minute
Symbol: NIFTY Options (All Expiries)

PERFORMANCE METRICS
-------------------
Total Trades: 1,247
Winning Trades: 777 (62.3%)
Losing Trades: 470 (37.7%)

Average Win: ₹245
Average Loss: ₹180
Win/Loss Ratio: 1.36

Total Profit: ₹1,24,500
Total Loss: ₹84,600
Net Profit: ₹39,900

Maximum Drawdown: -18.2% (₹22,750)
Sharpe Ratio: 1.45
Sortino Ratio: 2.03

Profit Factor: 1.47 (₹earned per ₹risked)
Recovery Factor: 1.75 (Net Profit / Max Drawdown)

MONTHLY BREAKDOWN
-----------------
Best Month: March 2023 (+₹8,450)
Worst Month: October 2022 (-₹5,230)
Avg Monthly Return: ₹1,108

Consecutive Wins: Max 12
Consecutive Losses: Max 7

=================================================
```