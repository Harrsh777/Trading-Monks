# Dark Bond 500 Backtesting Platform - User Guide

## 🎉 Welcome to Your Backtesting Platform!

Your fully functional, end-to-end backtesting platform is now ready! This system allows you to test trading strategies against historical Nifty data with beautiful visualizations and comprehensive performance metrics.

---

## 🚀 Quick Start

### 1. **Start the Development Server**

```bash
cd d:/Stock_Market/stock
npm run dev
```

The server will start on **http://localhost:3001** (or 3000 if available)

### 2. **Access the Backtest Dashboard**

Open your browser and navigate to:
```
http://localhost:3001/backtest
```

### 3. **Generate Sample Data**

1. Click the **"Generate Sample Data (1 Week)"** button
2. Wait for the data generation to complete (~2-3 seconds)
3. You'll see the data status update with the number of candles generated

### 4. **Configure Your Backtest**

- **Date Range**: Select start and end dates (auto-filled with available data)
- **Strategy**: Choose from 3 built-in strategies:
  - **Simple Momentum**: SMA crossover + RSI confirmation
  - **Mean Reversion**: RSI oversold bounce strategy
  - **Breakout**: Volume + price breakout strategy
- **Capital**: Set your initial capital (default: ₹1,00,000)
- **Risk Management**:
  - Risk per trade: 0.5% - 10% of capital
  - Stop Loss: 0.5% - 10%
  - Target: 1% - 20%

### 5. **Run the Backtest**

Click **"Run Backtest"** and you'll be redirected to the results page automatically!

---

## 📊 Understanding Your Results

### **Key Metrics Dashboard**

1. **Total P&L**: Your total profit/loss in ₹ and percentage
2. **Win Rate**: Percentage of winning trades
3. **Max Drawdown**: Largest peak-to-trough decline
4. **Profit Factor**: Ratio of gross profit to gross loss

### **Equity Curve**

- Shows your account value over time
- Green area indicates growth
- Helps visualize strategy performance

### **Drawdown Chart**

- Red area shows periods of losses
- Helps identify risk periods
- Shows recovery patterns

### **Trade Log**

Detailed table showing:
- Entry/Exit timestamps
- Entry/Exit prices
- P&L per trade
- Signal type (TARGET, STOP_LOSS, SIGNAL_EXIT)

---

## 🏗️ System Architecture

```
Frontend (Next.js + React)
    ↓
API Routes (Next.js API)
    ↓
Backtesting Engine (TypeScript)
    ↓
Database (SQLite + better-sqlite3)
    ↓
Data Storage (Local filesystem)
```

### **Tech Stack**

- **Frontend**: Next.js 16, React 19, Tailwind CSS v4
- **Charts**: Recharts
- **Database**: SQLite (better-sqlite3)
- **Data Generation**: Custom OHLC generator with realistic patterns
- **Backtesting**: Custom engine with technical indicators (SMA, RSI)

---

## 📁 Project Structure

```
stock/
├── app/
│   ├── backtest/
│   │   ├── page.tsx                     # Main backtest dashboard
│   │   └── results/[id]/page.tsx        # Results visualization page
│   └── api/
│       ├── data/
│       │   ├── generate/route.ts        # Generate sample data
│       │   └── info/route.ts            # Get data info
│       └── backtest/
│           ├── run/route.ts             # Run backtest
│           └── results/[id]/route.ts    # Get results
├── lib/
│   ├── db.ts                            # Database initialization
│   ├── db-utils.ts                      # Database utility functions
│   ├── data-generator.ts                # Mock OHLC data generator
│   └── backtesting-engine.ts            # Core backtesting logic
├── data/
│   └── trading_monks.db                 # SQLite database
└── scripts/
    └── init-db.js                       # Database initialization
```

---

## 🎨 Features Implemented

### ✅ **Data Management**
- Generate realistic 1-week OHLC data (5-min intervals)
- Market hours simulation (9:15 AM - 3:30 PM)
- Weekend handling
- Volume patterns (higher at open/close)
- Trending behavior simulation

### ✅ **Backtesting Engine**
- Multiple strategy support
- Technical indicators (SMA, RSI)
- Position sizing based on risk
- Stop loss and target management
- P&L calculation with slippage consideration
- Comprehensive performance metrics

### ✅ **Performance Metrics**
- Total trades and win rate
- Average win/loss
- Largest win/loss
- Consecutive wins/losses
- Profit factor
- Sharpe ratio
- Maximum drawdown
- Equity curve generation

### ✅ **Beautiful UI**
- Trading Monks theme (obsidian + gold)
- Responsive design
- Real-time loading states
- Error handling
- Smooth animations
- Professional gradient effects

### ✅ **Data Visualization**
- Equity curve (area chart)
- Drawdown chart (area chart)
- Detailed trade log table
- Metric cards with color coding
- Interactive tooltips

---

## 🔧 Customization Guide

### **Add a New Strategy**

1. Edit `lib/backtesting-engine.ts`
2. Add your strategy to the `shouldEnter` and `shouldExit` functions:

```typescript
case 'your-strategy':
  // Buy condition
  return yourCondition;
```

3. Update the strategy selector in `app/backtest/page.tsx`

### **Change Data Duration**

In `app/api/data/generate/route.ts`, modify:
```typescript
const { days = 7 } = body; // Change 7 to any number
```

### **Adjust Risk Parameters**

In `app/backtest/page.tsx`, update the default values:
```typescript
const [initialCapital, setInitialCapital] = useState(100000); // Change here
const [riskPerTrade, setRiskPerTrade] = useState(2); // Change here
```

---

## 🐛 Troubleshooting

### **Port Already in Use**

If port 3000 is busy, Next.js will auto-use 3001 or another available port.

### **Database Not Found**

Run the initialization script:
```bash
node scripts/init-db.js
```

### **No Data Available**

Click "Generate Sample Data" on the backtest page or run:
```bash
curl -X POST http://localhost:3001/api/data/generate \
  -H "Content-Type: application/json" \
  -d '{"days": 7}'
```

### **Backtest Fails**

Check that:
1. Data is generated (check Data Status card)
2. Date range is within available data
3. All parameters are valid numbers

---

## 📈 Next Steps

### **Phase 2: Dhan API Integration**

Replace the mock data generator with real Dhan API calls:

1. Sign up for Dhan API access
2. Get API credentials
3. Update `lib/data-generator.ts` to fetch real data
4. Add authentication handling

### **Phase 3: Advanced Features**

- Multiple timeframes (1-min, 5-min, 15-min)
- Portfolio backtesting (multiple symbols)
- Parameter optimization
- Monte Carlo simulation
- Walk-forward analysis
- Export reports to PDF
- Save strategy configurations

### **Phase 4: Production Deployment**

- Deploy to Vercel/AWS
- PostgreSQL/TimescaleDB for production
- User authentication
- Cloud storage for large datasets

---

## 🎓 Strategy Descriptions

### **Simple Momentum**
- **Buy Signal**: Price crosses above 20-period SMA and RSI > 50
- **Sell Signal**: Price crosses below SMA or RSI > 70
- **Best For**: Trending markets

### **Mean Reversion**
- **Buy Signal**: RSI < 30 (oversold) and bullish candle
- **Sell Signal**: RSI > 70 (overbought)
- **Best For**: Range-bound markets

### **Breakout**
- **Buy Signal**: Price breaks 10-candle high with 1.5x volume
- **Sell Signal**: RSI < 50 (momentum loss)
- **Best For**: Volatile markets with clear breakouts

---

## 💡 Tips for Better Backtesting

1. **Don't overfit**: Test on different time periods
2. **Account for costs**: Current system assumes no brokerage
3. **Walk forward**: Test on unseen data
4. **Multiple strategies**: Combine uncorrelated strategies
5. **Risk management**: Lower risk per trade = smoother equity curve

---

## 📞 Support

For issues or questions, refer to:
- Dark500.md - Project requirements and architecture
- README.md - Main project documentation
- Trading Monks: https://tradingmonks.com

---

## 🎉 You're All Set!

Your backtesting platform is fully operational. Start by generating data, run your first backtest, and analyze the results!

**Happy Backtesting! 📊📈**
