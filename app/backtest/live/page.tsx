'use client';

import { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

interface Candle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface Position {
  entryPrice: number;
  entryTime: number;
  quantity: number;
  stopLoss: number;
  target: number;
}

export default function LiveBacktestPage() {
  const [candles, setCandles] = useState<Candle[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [position, setPosition] = useState<Position | null>(null);
  const [capital, setCapital] = useState(100000);
  const [trades, setTrades] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);

  // Strategy parameters
  const [strategy, setStrategy] = useState('simple-momentum');
  const [stopLossPercent, setStopLossPercent] = useState(1.5);
  const [targetPercent, setTargetPercent] = useState(3);

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    let interval: any;
    if (playing && currentIndex < candles.length - 1) {
      interval = setInterval(() => {
        handleNext();
      }, 1000); // Auto-advance every 1 second
    }
    return () => clearInterval(interval);
  }, [playing, currentIndex, candles.length]);

  const fetchData = async () => {
    try {
      const response = await fetch('/api/data/info');
      const data = await response.json();

      if (data.success && data.count > 0) {
        // Fetch all candles
        const startDate = new Date(data.dateRange.startDate);
        const endDate = new Date(data.dateRange.endDate);

        const backtestResponse = await fetch('/api/backtest/get-candles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startDate: startDate.toISOString().split('T')[0],
            endDate: endDate.toISOString().split('T')[0],
          }),
        });

        const candlesData = await backtestResponse.json();
        if (candlesData.success) {
          setCandles(candlesData.candles);
        }
      }
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  };

  const calculateSMA = (data: Candle[], period: number, index: number): number => {
    if (index < period - 1) return data[index].close;
    const slice = data.slice(Math.max(0, index - period + 1), index + 1);
    const sum = slice.reduce((acc, c) => acc + c.close, 0);
    return sum / slice.length;
  };

  const calculateRSI = (data: Candle[], period: number, index: number): number => {
    if (index < period) return 50;

    const changes = [];
    for (let i = Math.max(1, index - period); i <= index; i++) {
      changes.push(data[i].close - data[i - 1].close);
    }

    const gains = changes.filter(c => c > 0);
    const losses = changes.filter(c => c < 0).map(Math.abs);

    const avgGain = gains.length > 0 ? gains.reduce((a, b) => a + b, 0) / period : 0;
    const avgLoss = losses.length > 0 ? losses.reduce((a, b) => a + b, 0) / period : 0;

    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
  };

  const shouldEnter = (index: number): boolean => {
    if (index < 20) return false;

    const current = candles[index];
    const prev = candles[index - 1];
    const sma20Current = calculateSMA(candles, 20, index);
    const sma20Prev = calculateSMA(candles, 20, index - 1);
    const rsi = calculateRSI(candles, 14, index);

    switch (strategy) {
      case 'simple-momentum':
        return prev.close < sma20Prev && current.close > sma20Current && rsi > 50;
      case 'mean-reversion':
        return rsi < 30 && current.close > current.open;
      case 'breakout':
        const recentHigh = Math.max(...candles.slice(Math.max(0, index - 10), index).map(c => c.high));
        return current.close > recentHigh && current.volume > prev.volume * 1.5;
      default:
        return false;
    }
  };

  const shouldExit = (index: number): boolean => {
    if (index < 20) return false;

    const current = candles[index];
    const sma20 = calculateSMA(candles, 20, index);
    const rsi = calculateRSI(candles, 14, index);

    switch (strategy) {
      case 'simple-momentum':
        return current.close < sma20 || rsi > 70;
      case 'mean-reversion':
        return rsi > 70;
      case 'breakout':
        return rsi < 50;
      default:
        return false;
    }
  };

  const handleNext = () => {
    if (currentIndex >= candles.length - 1) {
      setPlaying(false);
      return;
    }

    const newIndex = currentIndex + 1;
    const currentCandle = candles[newIndex];

    // Check for exit if in position
    if (position) {
      let exitPrice: number | null = null;
      let exitReason = '';

      // Check stop loss
      if (currentCandle.low <= position.stopLoss) {
        exitPrice = position.stopLoss;
        exitReason = 'STOP_LOSS';
      }
      // Check target
      else if (currentCandle.high >= position.target) {
        exitPrice = position.target;
        exitReason = 'TARGET';
      }
      // Check strategy exit
      else if (shouldExit(newIndex)) {
        exitPrice = currentCandle.close;
        exitReason = 'SIGNAL_EXIT';
      }

      if (exitPrice) {
        const pnl = (exitPrice - position.entryPrice) * position.quantity;
        const newCapital = capital + pnl;

        setTrades([...trades, {
          entryTime: position.entryTime,
          exitTime: currentCandle.timestamp,
          entryPrice: position.entryPrice,
          exitPrice,
          pnl,
          pnlPercent: ((exitPrice - position.entryPrice) / position.entryPrice) * 100,
          reason: exitReason,
        }]);

        setCapital(newCapital);
        setPosition(null);
      }
    }
    // Check for entry if not in position
    else if (shouldEnter(newIndex)) {
      const entryPrice = currentCandle.close;
      const stopLoss = entryPrice * (1 - stopLossPercent / 100);
      const target = entryPrice * (1 + targetPercent / 100);
      const quantity = Math.floor((capital * 0.02) / (entryPrice - stopLoss));

      if (quantity > 0) {
        setPosition({
          entryPrice,
          entryTime: currentCandle.timestamp,
          quantity,
          stopLoss,
          target,
        });
      }
    }

    setCurrentIndex(newIndex);
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  const handleReset = () => {
    setCurrentIndex(0);
    setPosition(null);
    setCapital(100000);
    setTrades([]);
    setPlaying(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#08090B] via-[#0F1115] to-[#08090B] flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-[#D6B574] mx-auto mb-4"></div>
          <p className="text-gray-400">Loading data...</p>
        </div>
      </div>
    );
  }

  if (candles.length === 0) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#08090B] via-[#0F1115] to-[#08090B] flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-400 mb-4">No data available. Please generate data first.</p>
          <a
            href="/backtest"
            className="bg-[#D6B574] text-[#08090B] px-6 py-2 rounded-lg font-semibold hover:bg-[#F6E9C4]"
          >
            Go to Backtest
          </a>
        </div>
      </div>
    );
  }

  const currentCandle = candles[currentIndex];
  const chartData = candles.slice(Math.max(0, currentIndex - 50), currentIndex + 1).map(c => ({
    time: new Date(c.timestamp).toLocaleTimeString(),
    price: c.close,
    volume: c.volume,
  }));

  const winningTrades = trades.filter(t => t.pnl > 0).length;
  const winRate = trades.length > 0 ? (winningTrades / trades.length) * 100 : 0;
  const totalPnl = trades.reduce((sum, t) => sum + t.pnl, 0);

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#08090B] via-[#0F1115] to-[#08090B] text-white">
      {/* Header */}
      <header className="border-b border-[#D6B574]/20 bg-[#08090B]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <h1 className="text-2xl font-bold bg-gradient-to-r from-[#D6B574] via-[#F6E9C4] to-[#D6B574] bg-clip-text text-transparent">
            Live Backtesting - Step Through Time
          </h1>
          <p className="text-sm text-gray-400 mt-1">
            Candle {currentIndex + 1} of {candles.length} · {new Date(currentCandle.timestamp).toLocaleString()}
          </p>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Controls & Stats */}
          <div className="space-y-6">
            {/* Performance Stats */}
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Performance</h2>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-400">Capital:</span>
                  <span className={`font-semibold ${capital >= 100000 ? 'text-green-400' : 'text-red-400'}`}>
                    ₹{capital.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">P&L:</span>
                  <span className={`font-semibold ${totalPnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    ₹{totalPnl.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Trades:</span>
                  <span className="font-semibold text-[#F6E9C4]">{trades.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Win Rate:</span>
                  <span className="font-semibold text-[#F6E9C4]">{winRate.toFixed(1)}%</span>
                </div>
              </div>
            </div>

            {/* Current Position */}
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Position</h2>
              {position ? (
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Entry:</span>
                    <span className="text-[#F6E9C4]">₹{position.entryPrice.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Quantity:</span>
                    <span className="text-[#F6E9C4]">{position.quantity}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Stop Loss:</span>
                    <span className="text-red-400">₹{position.stopLoss.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Target:</span>
                    <span className="text-green-400">₹{position.target.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Unrealized P&L:</span>
                    <span className={`font-semibold ${currentCandle.close >= position.entryPrice ? 'text-green-400' : 'text-red-400'}`}>
                      ₹{((currentCandle.close - position.entryPrice) * position.quantity).toFixed(2)}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-gray-400 text-sm">No open position</p>
              )}
            </div>

            {/* Strategy Selection */}
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Strategy</h2>
              <select
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
                disabled={currentIndex > 0}
                className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white mb-3 disabled:opacity-50"
              >
                <option value="simple-momentum">Simple Momentum</option>
                <option value="mean-reversion">Mean Reversion</option>
                <option value="breakout">Breakout</option>
              </select>
              <div className="space-y-2 text-sm">
                <div>
                  <label className="text-gray-400 block mb-1">Stop Loss (%)</label>
                  <input
                    type="number"
                    value={stopLossPercent}
                    onChange={(e) => setStopLossPercent(Number(e.target.value))}
                    disabled={currentIndex > 0}
                    min="0.5"
                    max="10"
                    step="0.1"
                    className="w-full bg-[#1a1c20] border border-gray-700 rounded px-3 py-2 text-white disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="text-gray-400 block mb-1">Target (%)</label>
                  <input
                    type="number"
                    value={targetPercent}
                    onChange={(e) => setTargetPercent(Number(e.target.value))}
                    disabled={currentIndex > 0}
                    min="1"
                    max="20"
                    step="0.5"
                    className="w-full bg-[#1a1c20] border border-gray-700 rounded px-3 py-2 text-white disabled:opacity-50"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Center & Right: Chart & Controls */}
          <div className="lg:col-span-2 space-y-6">
            {/* Price Chart */}
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Price Chart (Last 50 Candles)</h2>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                  <XAxis dataKey="time" stroke="#666" tick={{ fontSize: 12 }} />
                  <YAxis stroke="#666" tick={{ fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1a1c20',
                      border: '1px solid #D6B574',
                      borderRadius: '8px',
                    }}
                  />
                  <Line type="monotone" dataKey="price" stroke="#D6B574" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Current Candle */}
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Current Candle</h2>
              <div className="grid grid-cols-5 gap-4">
                <div>
                  <p className="text-gray-400 text-sm mb-1">Open</p>
                  <p className="text-[#F6E9C4] font-semibold">₹{currentCandle.open.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-gray-400 text-sm mb-1">High</p>
                  <p className="text-green-400 font-semibold">₹{currentCandle.high.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-gray-400 text-sm mb-1">Low</p>
                  <p className="text-red-400 font-semibold">₹{currentCandle.low.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-gray-400 text-sm mb-1">Close</p>
                  <p className={`font-semibold ${currentCandle.close >= currentCandle.open ? 'text-green-400' : 'text-red-400'}`}>
                    ₹{currentCandle.close.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-gray-400 text-sm mb-1">Volume</p>
                  <p className="text-[#F6E9C4] font-semibold">{(currentCandle.volume / 1000).toFixed(0)}K</p>
                </div>
              </div>
            </div>

            {/* Controls */}
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
              <div className="flex gap-3">
                <button
                  onClick={handlePrevious}
                  disabled={currentIndex === 0}
                  className="flex-1 bg-[#1a1c20] border border-[#D6B574]/30 text-white py-3 rounded-lg font-semibold hover:bg-[#D6B574]/10 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                >
                  ← Previous 5 Min
                </button>
                <button
                  onClick={() => setPlaying(!playing)}
                  className="flex-1 bg-gradient-to-r from-[#D6B574] to-[#C9A961] text-[#08090B] py-3 rounded-lg font-semibold hover:shadow-lg transition-all"
                >
                  {playing ? '⏸ Pause' : '▶ Play Auto'}
                </button>
                <button
                  onClick={handleNext}
                  disabled={currentIndex >= candles.length - 1}
                  className="flex-1 bg-gradient-to-r from-[#D6B574] via-[#F6E9C4] to-[#D6B574] text-[#08090B] py-3 rounded-lg font-semibold hover:shadow-xl disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                >
                  Next 5 Min →
                </button>
                <button
                  onClick={handleReset}
                  className="flex-1 bg-red-500/20 border border-red-500/30 text-red-400 py-3 rounded-lg font-semibold hover:bg-red-500/30 transition-all"
                >
                  Reset
                </button>
              </div>
              <div className="mt-4">
                <div className="bg-[#1a1c20] rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-[#D6B574] to-[#F6E9C4] h-full transition-all duration-300"
                    style={{ width: `${((currentIndex + 1) / candles.length) * 100}%` }}
                  />
                </div>
                <p className="text-gray-400 text-sm text-center mt-2">
                  Progress: {((currentIndex + 1) / candles.length * 100).toFixed(1)}%
                </p>
              </div>
            </div>

            {/* Recent Trades */}
            {trades.length > 0 && (
              <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
                <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Recent Trades</h2>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {trades.slice(-5).reverse().map((trade, idx) => (
                    <div
                      key={idx}
                      className="bg-[#1a1c20] rounded-lg p-3 text-sm flex justify-between items-center"
                    >
                      <div>
                        <p className="text-gray-400">{new Date(trade.exitTime).toLocaleString()}</p>
                        <p className="text-[#F6E9C4]">
                          ₹{trade.entryPrice.toFixed(2)} → ₹{trade.exitPrice.toFixed(2)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className={`font-bold ${trade.pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                          ₹{trade.pnl.toFixed(2)}
                        </p>
                        <p className="text-xs text-gray-500">{trade.reason}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
