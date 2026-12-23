'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function BacktestPage() {
  const router = useRouter();
  const [dataInfo, setDataInfo] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // Form state
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [strategy, setStrategy] = useState('simple-momentum');
  const [initialCapital, setInitialCapital] = useState(100000);
  const [riskPerTrade, setRiskPerTrade] = useState(2);
  const [stopLoss, setStopLoss] = useState(1.5);
  const [target, setTarget] = useState(3);

  useEffect(() => {
    fetchDataInfo();
  }, []);

  const fetchDataInfo = async () => {
    try {
      const response = await fetch('/api/data/info');
      const data = await response.json();
      if (data.success) {
        setDataInfo(data);
        // Set default dates if data exists
        if (data.dateRange) {
          setStartDate(data.dateRange.startDate.split('T')[0]);
          setEndDate(data.dateRange.endDate.split('T')[0]);
        }
      }
    } catch (err) {
      console.error('Error fetching data info:', err);
    }
  };

  const handleGenerateData = async (days: number = 3) => {
    setGenerating(true);
    setError('');
    try {
      const response = await fetch('/api/data/generate-extended', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days }),
      });

      const data = await response.json();
      if (data.success) {
        await fetchDataInfo();
        alert(`✅ Successfully generated ${data.count} data points for ${days} days!`);
      } else {
        setError(data.error || 'Failed to generate data');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleRunBacktest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await fetch('/api/backtest/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startDate,
          endDate,
          strategy,
          initialCapital,
          riskPerTrade,
          stopLossPercent: stopLoss,
          targetPercent: target,
        }),
      });

      const data = await response.json();
      if (data.success) {
        // Redirect to results page
        router.push(`/backtest/results/${data.backtestId}`);
      } else {
        setError(data.error || 'Failed to run backtest');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#08090B] via-[#0F1115] to-[#08090B] text-white">
      {/* Header */}
      <header className="border-b border-[#D6B574]/20 bg-[#08090B]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 py-6 flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-[#D6B574] via-[#F6E9C4] to-[#D6B574] bg-clip-text text-transparent">
              Dark Bond 500 Backtesting Platform
            </h1>
            <p className="text-gray-400 mt-2">Test your trading strategies against historical data</p>
          </div>
          <div className="flex gap-3">
            <a
              href="/backtest/options"
              className="bg-gradient-to-r from-[#D6B574] via-[#F6E9C4] to-[#D6B574] text-[#08090B] px-5 py-3 rounded-lg font-bold hover:shadow-lg hover:shadow-[#D6B574]/30 transition-all duration-300 flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
              </svg>
              Options Strangle
            </a>
            <a
              href="/backtest/live"
              className="bg-[#1a1c20] border border-[#D6B574]/30 text-[#D6B574] px-5 py-3 rounded-lg font-semibold hover:bg-[#D6B574]/10 transition-all duration-300 flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Auto Mode
            </a>
            <a
              href="/backtest/manual"
              className="bg-[#1a1c20] border border-[#D6B574]/30 text-[#D6B574] px-5 py-3 rounded-lg font-semibold hover:bg-[#D6B574]/10 transition-all duration-300 flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
              Manual Mode
            </a>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Data Status Card */}
          <div className="lg:col-span-1">
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6 shadow-2xl">
              <h2 className="text-xl font-semibold text-[#D6B574] mb-4 flex items-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
                Data Status
              </h2>

              {dataInfo && dataInfo.count > 0 ? (
                <div className="space-y-3">
                  <div className="flex justify-between items-center py-2 border-b border-gray-700">
                    <span className="text-gray-400">Symbol:</span>
                    <span className="font-semibold text-[#F6E9C4]">{dataInfo.symbol}</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-gray-700">
                    <span className="text-gray-400">Candles:</span>
                    <span className="font-semibold text-[#F6E9C4]">{dataInfo.count.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-gray-700">
                    <span className="text-gray-400">From:</span>
                    <span className="font-semibold text-[#F6E9C4]">
                      {new Date(dataInfo.dateRange.startDate).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2">
                    <span className="text-gray-400">To:</span>
                    <span className="font-semibold text-[#F6E9C4]">
                      {new Date(dataInfo.dateRange.endDate).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-center py-8">
                  <p className="text-gray-400 mb-4">No data available yet</p>
                  <button
                    onClick={() => handleGenerateData(3)}
                    disabled={generating}
                    className="w-full bg-gradient-to-r from-[#D6B574] to-[#C9A961] text-[#08090B] font-semibold py-3 px-6 rounded-lg hover:shadow-lg hover:shadow-[#D6B574]/30 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {generating ? (
                      <span className="flex items-center justify-center gap-2">
                        <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                        Generating...
                      </span>
                    ) : (
                      'Generate Sample Data (3 Days)'
                    )}
                  </button>
                </div>
              )}

              {dataInfo && dataInfo.count > 0 && (
                <button
                  onClick={() => handleGenerateData(3)}
                  disabled={generating}
                  className="mt-4 w-full bg-[#1a1c20] border border-[#D6B574]/30 text-[#D6B574] font-semibold py-2 px-4 rounded-lg hover:bg-[#D6B574]/10 transition-all duration-300 disabled:opacity-50"
                >
                  {generating ? 'Generating...' : 'Regenerate Data (3 Days)'}
                </button>
              )}
            </div>
          </div>

          {/* Backtest Configuration */}
          <div className="lg:col-span-2">
            <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-8 shadow-2xl">
              <h2 className="text-2xl font-semibold text-[#D6B574] mb-6 flex items-center gap-2">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                Backtest Configuration
              </h2>

              <form onSubmit={handleRunBacktest} className="space-y-6">
                {/* Date Range */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      required
                      className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-4 py-3 text-white focus:border-[#D6B574] focus:ring-1 focus:ring-[#D6B574] transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      End Date
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      required
                      className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-4 py-3 text-white focus:border-[#D6B574] focus:ring-1 focus:ring-[#D6B574] transition-colors"
                    />
                  </div>
                </div>

                {/* Strategy Selection */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Strategy
                  </label>
                  <select
                    value={strategy}
                    onChange={(e) => setStrategy(e.target.value)}
                    className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-4 py-3 text-white focus:border-[#D6B574] focus:ring-1 focus:ring-[#D6B574] transition-colors"
                  >
                    <option value="simple-momentum">Simple Momentum (SMA + RSI)</option>
                    <option value="mean-reversion">Mean Reversion (RSI Oversold)</option>
                    <option value="breakout">Breakout (Volume + Price)</option>
                  </select>
                </div>

                {/* Capital & Risk */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      Initial Capital (₹)
                    </label>
                    <input
                      type="number"
                      value={initialCapital}
                      onChange={(e) => setInitialCapital(Number(e.target.value))}
                      required
                      min="10000"
                      step="10000"
                      className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-4 py-3 text-white focus:border-[#D6B574] focus:ring-1 focus:ring-[#D6B574] transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      Risk Per Trade (%)
                    </label>
                    <input
                      type="number"
                      value={riskPerTrade}
                      onChange={(e) => setRiskPerTrade(Number(e.target.value))}
                      required
                      min="0.5"
                      max="10"
                      step="0.5"
                      className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-4 py-3 text-white focus:border-[#D6B574] focus:ring-1 focus:ring-[#D6B574] transition-colors"
                    />
                  </div>
                </div>

                {/* Stop Loss & Target */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      Stop Loss (%)
                    </label>
                    <input
                      type="number"
                      value={stopLoss}
                      onChange={(e) => setStopLoss(Number(e.target.value))}
                      required
                      min="0.5"
                      max="10"
                      step="0.1"
                      className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-4 py-3 text-white focus:border-[#D6B574] focus:ring-1 focus:ring-[#D6B574] transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      Target (%)
                    </label>
                    <input
                      type="number"
                      value={target}
                      onChange={(e) => setTarget(Number(e.target.value))}
                      required
                      min="1"
                      max="20"
                      step="0.5"
                      className="w-full bg-[#1a1c20] border border-gray-700 rounded-lg px-4 py-3 text-white focus:border-[#D6B574] focus:ring-1 focus:ring-[#D6B574] transition-colors"
                    />
                  </div>
                </div>

                {/* Error Message */}
                {error && (
                  <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
                    <p className="text-red-400 text-sm">{error}</p>
                  </div>
                )}

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={loading || !dataInfo || dataInfo.count === 0}
                  className="w-full bg-gradient-to-r from-[#D6B574] via-[#F6E9C4] to-[#D6B574] text-[#08090B] font-bold py-4 px-6 rounded-lg hover:shadow-xl hover:shadow-[#D6B574]/40 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none text-lg"
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-3">
                      <svg className="animate-spin h-6 w-6" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                      Running Backtest...
                    </span>
                  ) : (
                    'Run Backtest'
                  )}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
