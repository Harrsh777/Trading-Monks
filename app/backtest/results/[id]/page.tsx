'use client';

import { useState, useEffect, Suspense } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';

function ResultsContent() {
  const params = useParams();
  const router = useRouter();
  const backtestId = params.id as string;

  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchResults();
  }, [backtestId]);

  const fetchResults = async () => {
    try {
      const response = await fetch(`/api/backtest/results/${backtestId}`);
      const data = await response.json();

      if (data.success) {
        setResult(data.result);
      } else {
        setError(data.error || 'Failed to load results');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#08090B] via-[#0F1115] to-[#08090B] flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-[#D6B574] mx-auto mb-4"></div>
          <p className="text-gray-400">Loading backtest results...</p>
        </div>
      </div>
    );
  }

  if (error || !result) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#08090B] via-[#0F1115] to-[#08090B] flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-400 mb-4">{error || 'No results found'}</p>
          <button
            onClick={() => router.push('/backtest')}
            className="bg-[#D6B574] text-[#08090B] px-6 py-2 rounded-lg font-semibold hover:bg-[#F6E9C4] transition-colors"
          >
            Back to Backtest
          </button>
        </div>
      </div>
    );
  }

  const metadata = typeof result.metadata === 'string'
    ? JSON.parse(result.metadata)
    : (result.metadata || {});

  // Prepare equity curve data
  const equityCurveData = metadata.equityCurve
    ? metadata.equityCurve.map((point: any) => ({
        timestamp: new Date(point.timestamp).toLocaleTimeString(),
        equity: point.equity,
      }))
    : [];

  // Calculate drawdown data
  const drawdownData = metadata.equityCurve
    ? (() => {
        let peak = metadata.equityCurve[0].equity;
        return metadata.equityCurve.map((point: any) => {
          if (point.equity > peak) peak = point.equity;
          const drawdown = ((point.equity - peak) / peak) * 100;
          return {
            timestamp: new Date(point.timestamp).toLocaleTimeString(),
            drawdown: drawdown,
          };
        });
      })()
    : [];

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#08090B] via-[#0F1115] to-[#08090B] text-white">
      {/* Header */}
      <header className="border-b border-[#D6B574]/20 bg-[#08090B]/80 backdrop-blur-md sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold bg-gradient-to-r from-[#D6B574] via-[#F6E9C4] to-[#D6B574] bg-clip-text text-transparent">
              Backtest Results
            </h1>
            <p className="text-sm text-gray-400 mt-1">
              {result.strategy_name} · {new Date(result.date_from).toLocaleDateString()} to{' '}
              {new Date(result.date_to).toLocaleDateString()}
            </p>
          </div>
          <button
            onClick={() => router.push('/backtest')}
            className="bg-[#1a1c20] border border-[#D6B574]/30 text-[#D6B574] px-6 py-2 rounded-lg font-semibold hover:bg-[#D6B574]/10 transition-all"
          >
            New Backtest
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-8 space-y-8">
        {/* Key Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <MetricCard
            title="Total P&L"
            value={`₹${result.total_pnl.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
            subtitle={`${metadata.totalPnlPercent?.toFixed(2)}%`}
            positive={result.total_pnl >= 0}
          />
          <MetricCard
            title="Win Rate"
            value={`${result.win_rate.toFixed(1)}%`}
            subtitle={`${result.winning_trades}/${result.total_trades} trades`}
            positive={result.win_rate >= 50}
          />
          <MetricCard
            title="Max Drawdown"
            value={`₹${result.max_drawdown.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
            subtitle={`${metadata.maxDrawdownPercent?.toFixed(2)}%`}
            positive={false}
          />
          <MetricCard
            title="Profit Factor"
            value={metadata.profitFactor?.toFixed(2) || 'N/A'}
            subtitle={result.sharpe_ratio ? `Sharpe: ${result.sharpe_ratio.toFixed(2)}` : 'N/A'}
            positive={metadata.profitFactor >= 1}
          />
        </div>

        {/* Equity Curve */}
        <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6 shadow-2xl">
          <h2 className="text-xl font-semibold text-[#D6B574] mb-6">Equity Curve</h2>
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={equityCurveData}>
              <defs>
                <linearGradient id="equityGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#D6B574" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#D6B574" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis
                dataKey="timestamp"
                stroke="#666"
                tick={{ fontSize: 12 }}
                interval={Math.floor(equityCurveData.length / 10)}
              />
              <YAxis
                stroke="#666"
                tick={{ fontSize: 12 }}
                tickFormatter={(value) => `₹${(value / 1000).toFixed(0)}K`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#1a1c20',
                  border: '1px solid #D6B574',
                  borderRadius: '8px',
                }}
                formatter={(value: any) => [`₹${value.toLocaleString()}`, 'Equity']}
              />
              <Area
                type="monotone"
                dataKey="equity"
                stroke="#D6B574"
                strokeWidth={2}
                fill="url(#equityGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Drawdown Chart */}
        <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6 shadow-2xl">
          <h2 className="text-xl font-semibold text-[#D6B574] mb-6">Drawdown</h2>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={drawdownData}>
              <defs>
                <linearGradient id="drawdownGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis
                dataKey="timestamp"
                stroke="#666"
                tick={{ fontSize: 12 }}
                interval={Math.floor(drawdownData.length / 10)}
              />
              <YAxis stroke="#666" tick={{ fontSize: 12 }} tickFormatter={(value) => `${value.toFixed(0)}%`} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#1a1c20',
                  border: '1px solid #ef4444',
                  borderRadius: '8px',
                }}
                formatter={(value: any) => [`${value.toFixed(2)}%`, 'Drawdown']}
              />
              <Area
                type="monotone"
                dataKey="drawdown"
                stroke="#ef4444"
                strokeWidth={2}
                fill="url(#drawdownGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Additional Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <StatCard label="Average Win" value={`₹${metadata.avgWin?.toFixed(2) || 0}`} />
          <StatCard label="Average Loss" value={`₹${metadata.avgLoss?.toFixed(2) || 0}`} />
          <StatCard label="Largest Win" value={`₹${metadata.largestWin?.toFixed(2) || 0}`} />
          <StatCard label="Largest Loss" value={`₹${metadata.largestLoss?.toFixed(2) || 0}`} />
          <StatCard label="Consecutive Wins" value={metadata.consecutiveWins || 0} />
          <StatCard label="Consecutive Losses" value={metadata.consecutiveLosses || 0} />
        </div>

        {/* Trade Log */}
        <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6 shadow-2xl">
          <h2 className="text-xl font-semibold text-[#D6B574] mb-6">
            Trade Log ({result.trades?.length || 0} trades)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-700">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">#</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Entry Time</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Exit Time</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">Entry Price</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">Exit Price</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">Qty</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">P&L</th>
                  <th className="text-center py-3 px-4 text-gray-400 font-medium">Type</th>
                </tr>
              </thead>
              <tbody>
                {result.trades?.map((trade: any, index: number) => (
                  <tr
                    key={trade.id}
                    className="border-b border-gray-800 hover:bg-[#1a1c20] transition-colors"
                  >
                    <td className="py-3 px-4 text-gray-300">{index + 1}</td>
                    <td className="py-3 px-4 text-gray-300">
                      {new Date(trade.entryTime).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-gray-300">
                      {new Date(trade.exitTime).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right text-gray-300">
                      ₹{trade.entryPrice.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right text-gray-300">
                      ₹{trade.exitPrice.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right text-gray-300">{trade.quantity}</td>
                    <td
                      className={`py-3 px-4 text-right font-semibold ${
                        trade.pnl >= 0 ? 'text-green-400' : 'text-red-400'
                      }`}
                    >
                      ₹{trade.pnl.toFixed(2)} ({trade.pnlPercentage.toFixed(2)}%)
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`px-2 py-1 rounded text-xs font-medium ${
                          trade.signalType === 'TARGET'
                            ? 'bg-green-500/20 text-green-400'
                            : trade.signalType === 'STOP_LOSS'
                            ? 'bg-red-500/20 text-red-400'
                            : 'bg-blue-500/20 text-blue-400'
                        }`}
                      >
                        {trade.signalType}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  title,
  value,
  subtitle,
  positive,
}: {
  title: string;
  value: string;
  subtitle: string;
  positive: boolean;
}) {
  return (
    <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-xl p-6 shadow-lg">
      <p className="text-gray-400 text-sm mb-2">{title}</p>
      <p
        className={`text-2xl font-bold ${
          positive ? 'text-green-400' : 'text-red-400'
        }`}
      >
        {value}
      </p>
      <p className="text-gray-500 text-xs mt-1">{subtitle}</p>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-[#0F1115] border border-[#D6B574]/20 rounded-lg p-4">
      <p className="text-gray-400 text-sm">{label}</p>
      <p className="text-[#F6E9C4] text-lg font-semibold mt-1">{value}</p>
    </div>
  );
}

export default function ResultsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gradient-to-br from-[#08090B] via-[#0F1115] to-[#08090B] flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-[#D6B574] mx-auto mb-4"></div>
            <p className="text-gray-400">Loading backtest results...</p>
          </div>
        </div>
      }
    >
      <ResultsContent />
    </Suspense>
  );
}
