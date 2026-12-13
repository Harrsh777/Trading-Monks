'use client';

import { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Bar, BarChart } from 'recharts';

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
}

export default function ManualBacktestPage() {
  const [candles, setCandles] = useState<Candle[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [position, setPosition] = useState<Position | null>(null);
  const [capital, setCapital] = useState(100000);
  const [trades, setTrades] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // User inputs for signals
  const [buySignal, setBuySignal] = useState(false);
  const [sellSignal, setSellSignal] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [stopLoss, setStopLoss] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);

  // Notes for Dark Bond 500 calculations
  const [userNotes, setUserNotes] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const response = await fetch('/api/data/info');
      const data = await response.json();

      if (data.success && data.count > 0) {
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

  const handleNext = () => {
    if (currentIndex >= candles.length - 1) return;

    const newIndex = currentIndex + 1;
    const currentCandle = candles[newIndex];

    // Check stop loss and target if in position
    if (position) {
      let shouldExit = false;
      let exitPrice = currentCandle.close;
      let exitReason = '';

      if (stopLoss && currentCandle.low <= stopLoss) {
        exitPrice = stopLoss;
        exitReason = 'STOP_LOSS';
        shouldExit = true;
      } else if (target && currentCandle.high >= target) {
        exitPrice = target;
        exitReason = 'TARGET';
        shouldExit = true;
      } else if (sellSignal) {
        exitPrice = currentCandle.close;
        exitReason = 'MANUAL_SELL';
        shouldExit = true;
      }

      if (shouldExit) {
        const pnl = (exitPrice - position.entryPrice) * position.quantity;
        const newCapital = capital + pnl;

        setTrades([...trades, {
          entryTime: position.entryTime,
          exitTime: currentCandle.timestamp,
          entryPrice: position.entryPrice,
          exitPrice,
          quantity: position.quantity,
          pnl,
          pnlPercent: ((exitPrice - position.entryPrice) / position.entryPrice) * 100,
          reason: exitReason,
          notes: userNotes,
        }]);

        setCapital(newCapital);
        setPosition(null);
        setStopLoss(null);
        setTarget(null);
        setUserNotes('');
      }
    }

    // Handle buy signal
    if (buySignal && !position) {
      const entryPrice = currentCandle.close;
      setPosition({
        entryPrice,
        entryTime: currentCandle.timestamp,
        quantity,
      });
    }

    // Reset signals
    setBuySignal(false);
    setSellSignal(false);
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
    setBuySignal(false);
    setSellSignal(false);
    setStopLoss(null);
    setTarget(null);
    setUserNotes('');
  };

  const handleManualBuy = () => {
    if (position) {
      alert('Already in a position!');
      return;
    }
    setBuySignal(true);
  };

  const handleManualSell = () => {
    if (!position) {
      alert('No position to sell!');
      return;
    }
    setSellSignal(true);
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
  }));

  const volumeData = candles.slice(Math.max(0, currentIndex - 20), currentIndex + 1).map(c => ({
    time: new Date(c.timestamp).toLocaleTimeString(),
    volume: c.volume / 1000,
  }));

  const winningTrades = trades.filter(t => t.pnl > 0).length;
  const winRate = trades.length > 0 ? (winningTrades / trades.length) * 100 : 0;
  const totalPnl = trades.reduce((sum, t) => sum + t.pnl, 0);

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#08090B] via-[#0F1115] to-[#08090B] text-white">
      {/* Header */}
      <header className="border-b border-[#D6B574]/20 bg-[#08090B]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold bg-gradient-to-r from-[#D6B574] via-[#F6E9C4] to-[#D6B574] bg-clip-text text-transparent">
              Manual Backtesting - Dark Bond 500
            </h1>
            <p className="text-sm text-gray-400 mt-1">
              Input your own signals based on proprietary indicators
            </p>
          </div>
          <a
            href="/backtest"
            className="bg-[#1a1c20] border border-[#D6B574]/30 text-[#D6B574] px-4 py-2 rounded-lg font-semibold hover:bg-[#D6B574]/10 transition-all"
          >
            ← Back
          </a>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Controls & Stats */}
          <div className="space-y-6">
            {/* Performance */}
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
                  <span className="text-gray-400">Return:</span>
                  <span className={`font-semibold ${totalPnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {((totalPnl / 100000) * 100).toFixed(2)}%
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
              <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Current Position</h2>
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
                    <span className="text-gray-400">Current Price:</span>
                    <span className="text-[#F6E9C4]">₹{currentCandle.close.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Unrealized P&L:</span>
                    <span className={`font-bold ${currentCandle.close >= position.entryPrice ? 'text-green-400' : 'text-red-400'}`}>
                      ₹{((currentCandle.close - position.entryPrice) * position.quantity).toFixed(2)}
                    </span>
                  </div>
                  {stopLoss && (
                    <div className="flex justify-between">
                      <span className="text-gray-400">Stop Loss:</span>
                      <span className="text-red-400">₹{stopLoss.toFixed(2)}</span>
                    </div>
                  )}
                  {target && (
                    <div className="flex justify-between">
                      <span className="text-gray-400">Target:</span>
                      <span className="text-green-400">₹{target.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-gray-400 text-sm">No open position</p>
              )}
            </div>

            {/* Trading Controls */}
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Your Trading Signals</h2>
              <div className="space-y-3">
                {!position ? (
                  <>
                    <div>
                      <label className="text-gray-400 text-sm block mb-2">Quantity</label>
                      <input
                        type="number"
                        value={quantity}
                        onChange={(e) => setQuantity(Number(e.target.value))}
                        min="1"
                        className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-3 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="text-gray-400 text-sm block mb-2">Stop Loss (₹)</label>
                      <input
                        type="number"
                        value={stopLoss || ''}
                        onChange={(e) => setStopLoss(Number(e.target.value) || null)}
                        step="0.1"
                        placeholder="Optional"
                        className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-3 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="text-gray-400 text-sm block mb-2">Target (₹)</label>
                      <input
                        type="number"
                        value={target || ''}
                        onChange={(e) => setTarget(Number(e.target.value) || null)}
                        step="0.1"
                        placeholder="Optional"
                        className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-3 py-2 text-white"
                      />
                    </div>
                    <button
                      onClick={handleManualBuy}
                      className="w-full bg-green-500 hover:bg-green-600 text-white font-bold py-3 rounded-lg transition-all"
                    >
                      🟢 BUY Signal
                    </button>
                  </>
                ) : (
                  <button
                    onClick={handleManualSell}
                    className="w-full bg-red-500 hover:bg-red-600 text-white font-bold py-3 rounded-lg transition-all"
                  >
                    🔴 SELL Signal
                  </button>
                )}
                <div>
                  <label className="text-gray-400 text-sm block mb-2">Notes (Dark Bond 500 Calculation)</label>
                  <textarea
                    value={userNotes}
                    onChange={(e) => setUserNotes(e.target.value)}
                    placeholder="Why are you entering/exiting based on your indicator?"
                    rows={3}
                    className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Center & Right */}
          <div className="lg:col-span-2 space-y-6">
            {/* Time & Progress */}
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-lg font-semibold text-[#D6B574]">
                  {new Date(currentCandle.timestamp).toLocaleString('en-IN')}
                </h2>
                <span className="text-gray-400 text-sm">
                  Candle {currentIndex + 1} / {candles.length}
                </span>
              </div>
              <div className="bg-[#1a1c20] rounded-full h-3 overflow-hidden mb-4">
                <div
                  className="bg-gradient-to-r from-[#D6B574] to-[#F6E9C4] h-full transition-all duration-300"
                  style={{ width: `${((currentIndex + 1) / candles.length) * 100}%` }}
                />
              </div>
              <div className="flex gap-3">
                <button
                  onClick={handlePrevious}
                  disabled={currentIndex === 0}
                  className="flex-1 bg-[#1a1c20] border border-[#D6B574]/30 text-white py-3 rounded-lg font-semibold hover:bg-[#D6B574]/10 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                >
                  ← Previous 5 Min
                </button>
                <button
                  onClick={handleNext}
                  disabled={currentIndex >= candles.length - 1}
                  className="flex-1 bg-gradient-to-r from-[#D6B574] via-[#F6E9C4] to-[#D6B574] text-[#08090B] py-3 rounded-lg font-bold hover:shadow-xl disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                >
                  Next 5 Min →
                </button>
                <button
                  onClick={handleReset}
                  className="bg-red-500/20 border border-red-500/30 text-red-400 px-6 py-3 rounded-lg font-semibold hover:bg-red-500/30 transition-all"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Price Chart */}
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Price Chart (Last 50 Candles)</h2>
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                  <XAxis dataKey="time" stroke="#666" tick={{ fontSize: 11 }} />
                  <YAxis stroke="#666" tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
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

            {/* Current Candle OHLC */}
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Current Candle (5-min OHLC)</h2>
              <div className="grid grid-cols-5 gap-4">
                <div>
                  <p className="text-gray-400 text-sm mb-1">Open</p>
                  <p className="text-[#F6E9C4] font-bold">₹{currentCandle.open.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-gray-400 text-sm mb-1">High</p>
                  <p className="text-green-400 font-bold">₹{currentCandle.high.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-gray-400 text-sm mb-1">Low</p>
                  <p className="text-red-400 font-bold">₹{currentCandle.low.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-gray-400 text-sm mb-1">Close</p>
                  <p className={`font-bold ${currentCandle.close >= currentCandle.open ? 'text-green-400' : 'text-red-400'}`}>
                    ₹{currentCandle.close.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-gray-400 text-sm mb-1">Volume</p>
                  <p className="text-[#F6E9C4] font-bold">{(currentCandle.volume / 1000).toFixed(0)}K</p>
                </div>
              </div>
            </div>

            {/* Volume Chart */}
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Volume</h2>
              <ResponsiveContainer width="100%" height={150}>
                <BarChart data={volumeData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                  <XAxis dataKey="time" stroke="#666" tick={{ fontSize: 10 }} />
                  <YAxis stroke="#666" tick={{ fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1a1c20',
                      border: '1px solid #D6B574',
                      borderRadius: '8px',
                    }}
                  />
                  <Bar dataKey="volume" fill="#D6B574" />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Trade History */}
            {trades.length > 0 && (
              <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6">
                <h2 className="text-lg font-semibold text-[#D6B574] mb-4">Trade History</h2>
                <div className="space-y-3 max-h-80 overflow-y-auto">
                  {trades.slice().reverse().map((trade, idx) => (
                    <div
                      key={idx}
                      className="bg-[#1a1c20] rounded-lg p-4 border border-gray-700"
                    >
                      <div className="flex justify-between items-start mb-2">
                        <div className="text-sm">
                          <p className="text-gray-400">Entry: {new Date(trade.entryTime).toLocaleString('en-IN')}</p>
                          <p className="text-gray-400">Exit: {new Date(trade.exitTime).toLocaleString('en-IN')}</p>
                          <p className="text-[#F6E9C4] mt-1">
                            ₹{trade.entryPrice.toFixed(2)} → ₹{trade.exitPrice.toFixed(2)} × {trade.quantity}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className={`text-lg font-bold ${trade.pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                            ₹{trade.pnl.toFixed(2)}
                          </p>
                          <p className={`text-sm ${trade.pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                            {trade.pnlPercent.toFixed(2)}%
                          </p>
                          <span className="text-xs bg-[#D6B574]/20 text-[#D6B574] px-2 py-1 rounded mt-1 inline-block">
                            {trade.reason}
                          </span>
                        </div>
                      </div>
                      {trade.notes && (
                        <div className="mt-2 pt-2 border-t border-gray-700">
                          <p className="text-xs text-gray-400 mb-1">Your Notes:</p>
                          <p className="text-sm text-[#F6E9C4]">{trade.notes}</p>
                        </div>
                      )}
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
