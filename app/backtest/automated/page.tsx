'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowLeft, CheckCircle2, Filter, Layers, Search, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react';

interface BacktestRun {
  id: string;
  name: string;
  strategy_key: string;
  underlying: string;
  timeframe: string;
  ce_relative_strike: string | null;
  pe_relative_strike: string | null;
  from_date: string;
  to_date: string;
  initial_capital: number;
  lot_size: number;
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  win_rate_pct: number;
  gross_pnl: number;
  total_costs: number;
  net_pnl: number;
  net_return_pct: number;
  profit_factor: number;
  expectancy_per_trade: number;
  avg_win: number;
  avg_loss: number;
  largest_win: number;
  largest_loss: number;
  max_drawdown: number;
  max_drawdown_pct: number;
  sharpe_ratio: number | null;
  sortino_ratio: number | null;
  max_consec_wins: number;
  max_consec_losses: number;
  notes: string | null;
  created_at: string;
}

interface TradeRow {
  id: number;
  trade_date: string;
  direction: string;
  entry_ts: number;
  exit_ts: number;
  entry_price: number;
  exit_price: number;
  ce_strike: number | null;
  pe_strike: number | null;
  ce_entry_price: number | null;
  ce_exit_price: number | null;
  pe_entry_price: number | null;
  pe_exit_price: number | null;
  quantity: number;
  gross_pnl: number;
  slippage_cost: number;
  charges_cost: number;
  net_pnl: number;
  pnl_pct: number | null;
  exit_reason: string;
  is_expiry_day: boolean;
  entry_indicators: Record<string, number | null> | null;
  exit_indicators: Record<string, number | null> | null;
}

interface DetailResponse {
  success: boolean;
  run: BacktestRun;
  analytics: {
    equityCurve: { date: string; equity: number; drawdown: number; pnl: number }[];
    byYear: { year: string; trades: number; wins: number; netPnl: number }[];
    expirySplit: {
      expiry: { trades: number; wins: number; netPnl: number };
      nonExpiry: { trades: number; wins: number; netPnl: number };
    };
    byExitReason: { reason: string; trades: number; netPnl: number }[];
  };
  trades: TradeRow[];
}

function fmtIST(ts: number): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ts * 1000));
  } catch {
    return String(ts);
  }
}

function fmtINR(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  const sign = v < 0 ? '-' : '';
  return `${sign}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export default function AutomatedProofDashboard() {
  const [runs, setRuns] = useState<BacktestRun[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [loadingRuns, setLoadingRuns] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState('');

  // Trade ledger filters
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'wins' | 'losses' | 'expiry'>('all');
  const [page, setPage] = useState(0);
  const [expandedTrade, setExpandedTrade] = useState<number | null>(null);
  const PAGE_SIZE = 25;

  useEffect(() => {
    (async () => {
      setLoadingRuns(true);
      try {
        const res = await fetch('/api/backtest/proof');
        const json = await res.json();
        if (!json.success) {
          setError(json.error || 'Failed to load runs');
          return;
        }
        const list = (json.runs || []) as BacktestRun[];
        setRuns(list);
        if (list.length > 0) {
          const best = [...list].sort((a, b) => Number(b.net_pnl) - Number(a.net_pnl))[0];
          setSelectedId(best.id);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Network error');
      } finally {
        setLoadingRuns(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    (async () => {
      setLoadingDetail(true);
      setPage(0);
      setExpandedTrade(null);
      try {
        const res = await fetch(`/api/backtest/proof/${encodeURIComponent(selectedId)}`);
        const json = (await res.json()) as DetailResponse;
        if (active && json.success) setDetail(json);
      } catch {
        // ignore transient error
      } finally {
        if (active) setLoadingDetail(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedId]);

  const filteredTrades = useMemo(() => {
    if (!detail?.trades) return [];
    return detail.trades.filter((t) => {
      if (filterMode === 'wins' && Number(t.net_pnl) <= 0) return false;
      if (filterMode === 'losses' && Number(t.net_pnl) > 0) return false;
      if (filterMode === 'expiry' && !t.is_expiry_day) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          t.trade_date.toLowerCase().includes(q) ||
          t.exit_reason.toLowerCase().includes(q) ||
          String(t.ce_strike ?? '').includes(q) ||
          String(t.pe_strike ?? '').includes(q)
        );
      }
      return true;
    });
  }, [detail, filterMode, search]);

  const pageCount = Math.max(1, Math.ceil(filteredTrades.length / PAGE_SIZE));
  const pagedTrades = filteredTrades.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const run = detail?.run;

  return (
    <div className="min-h-screen bg-[#0c0f14] text-[#ece8df] px-4 py-8 md:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header & Module Switcher */}
        <div className="flex flex-col gap-4 border-b border-white/10 pb-6 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.18em] text-[#d6b574]">
              <ShieldCheck size={14} /> Verified 3-Year Dhan Options Data · Zero Look-Ahead
            </div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">
              Automated Proof Backtest Dashboard
            </h1>
            <p className="mt-1 text-sm text-[#8e98a6]">
              Real NIFTY 5m rolling options (2023-12-26 → 2026-12-24) · next-bar-open fills · slippage & brokerage deducted · expandable indicator snapshots per trade
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/backtest"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-[#cfd5de] hover:border-[#d6b574]/60 hover:text-white"
            >
              <ArrowLeft size={13} /> Backtest Hub
            </Link>
            <Link
              href="/backtest/options"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#d6b574]/15 px-4 py-2 text-xs font-medium text-[#f1dca8] border border-[#d6b574]/35 hover:bg-[#d6b574]/25"
            >
              <Layers size={13} /> Open Manual Testing Lab
            </Link>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Strategy Comparison Table */}
        <div className="rounded-2xl border border-white/10 bg-[#12161e] p-4 md:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#d6b574]">
              All Tested Strategies ({runs.length}) — Click Any Row to Inspect Full Proof
            </h2>
            <span className="font-mono text-[11px] text-[#8691a0]">
              Sorted by run · Lot size = 25 · Short combined premium
            </span>
          </div>

          {loadingRuns ? (
            <div className="py-8 text-center text-sm text-[#8691a0]">Loading verified backtest runs from Supabase...</div>
          ) : runs.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#8691a0]">
              No proof runs found yet. Execute <code>node scripts/run-proof-backtests.mjs</code> to populate results.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-white/10 font-mono text-[10px] uppercase tracking-wider text-[#8691a0]">
                  <tr>
                    <th className="py-2.5 pr-4">Strategy</th>
                    <th className="py-2.5 px-2">Legs</th>
                    <th className="py-2.5 px-2 text-right">Trades</th>
                    <th className="py-2.5 px-2 text-right">Win Rate</th>
                    <th className="py-2.5 px-2 text-right">Net P&amp;L</th>
                    <th className="py-2.5 px-2 text-right">Profit Factor</th>
                    <th className="py-2.5 px-2 text-right">Max DD</th>
                    <th className="py-2.5 px-2 text-right">Sharpe</th>
                    <th className="py-2.5 pl-2 text-right">Expectancy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {runs.map((r) => {
                    const selected = r.id === selectedId;
                    const positive = Number(r.net_pnl) >= 0;
                    return (
                      <tr
                        key={r.id}
                        onClick={() => setSelectedId(r.id)}
                        className={`cursor-pointer transition-colors ${
                          selected ? 'bg-[#d6b574]/12 text-white' : 'hover:bg-white/5 text-[#cfd5de]'
                        }`}
                      >
                        <td className="py-2.5 pr-4 font-medium">
                          {selected && <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-[#d6b574]" />}
                          {r.name}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-[11px] text-[#8691a0]">
                          {r.ce_relative_strike}/{r.pe_relative_strike}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono">{r.total_trades}</td>
                        <td className="py-2.5 px-2 text-right font-mono">{Number(r.win_rate_pct).toFixed(1)}%</td>
                        <td className={`py-2.5 px-2 text-right font-mono font-semibold ${positive ? 'text-[#52b69c]' : 'text-[#dc7472]'}`}>
                          {fmtINR(r.net_pnl)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono">{Number(r.profit_factor).toFixed(2)}</td>
                        <td className="py-2.5 px-2 text-right font-mono text-[#dc7472]">{fmtINR(r.max_drawdown)}</td>
                        <td className="py-2.5 px-2 text-right font-mono">{r.sharpe_ratio != null ? Number(r.sharpe_ratio).toFixed(2) : '—'}</td>
                        <td className="py-2.5 pl-2 text-right font-mono">{fmtINR(r.expectancy_per_trade)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Selected Run Deep-Dive */}
        {loadingDetail && (
          <div className="py-10 text-center text-sm text-[#8691a0]">Loading trade-by-trade proof...</div>
        )}

        {!loadingDetail && run && detail && (
          <>
            {/* KPI Strip */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {[
                { label: 'Net P&L (after costs)', value: fmtINR(run.net_pnl), sub: `Gross: ${fmtINR(run.gross_pnl)}`, color: Number(run.net_pnl) >= 0 ? 'text-[#52b69c]' : 'text-[#dc7472]' },
                { label: 'Win Rate', value: `${Number(run.win_rate_pct).toFixed(1)}%`, sub: `${run.winning_trades}W / ${run.losing_trades}L`, color: 'text-white' },
                { label: 'Profit Factor', value: Number(run.profit_factor).toFixed(2), sub: `Exp: ${fmtINR(run.expectancy_per_trade)}/tr`, color: 'text-[#d6b574]' },
                { label: 'Max Drawdown', value: fmtINR(run.max_drawdown), sub: `${Number(run.max_drawdown_pct).toFixed(1)}% of capital`, color: 'text-[#dc7472]' },
                { label: 'Total Costs Deducted', value: fmtINR(run.total_costs), sub: `${run.total_trades} trades`, color: 'text-[#cfd5de]' },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-xl border border-white/10 bg-[#12161e] p-4">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#8691a0]">{kpi.label}</div>
                  <div className={`mt-1 text-xl font-semibold font-mono ${kpi.color}`}>{kpi.value}</div>
                  <div className="mt-0.5 text-[11px] text-[#8691a0]">{kpi.sub}</div>
                </div>
              ))}
            </div>

            {/* Equity Curve & Yearly Breakdown */}
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-[#12161e] p-4 lg:col-span-2">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[#d6b574]">
                    Equity Curve (₹1,00,000 Base)
                  </h3>
                  <span className="font-mono text-[11px] text-[#8691a0]">
                    {run.from_date} → {run.to_date}
                  </span>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={detail.analytics.equityCurve}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1f2632" />
                      <XAxis dataKey="date" tick={{ fill: '#8691a0', fontSize: 10 }} minTickGap={45} />
                      <YAxis tick={{ fill: '#8691a0', fontSize: 10 }} domain={['auto', 'auto']} />
                      <Tooltip
                        contentStyle={{ background: '#0e1218', border: '1px solid #2b3340', borderRadius: 8, fontSize: 12 }}
                        formatter={(v) => [fmtINR(Number(v)), 'Equity']}
                      />
                      <Area type="monotone" dataKey="equity" stroke="#52b69c" fill="#52b69c" fillOpacity={0.14} strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="space-y-4">
                <div className="rounded-2xl border border-white/10 bg-[#12161e] p-4">
                  <h3 className="mb-3 text-xs font-mono uppercase tracking-wider text-[#d6b574]">
                    Year-by-Year Net P&amp;L
                  </h3>
                  <div className="h-36 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={detail.analytics.byYear}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1f2632" />
                        <XAxis dataKey="year" tick={{ fill: '#8691a0', fontSize: 11 }} />
                        <YAxis tick={{ fill: '#8691a0', fontSize: 10 }} />
                        <Tooltip
                          contentStyle={{ background: '#0e1218', border: '1px solid #2b3340', borderRadius: 8, fontSize: 12 }}
                          formatter={(v) => [fmtINR(Number(v)), 'Net P&L']}
                        />
                        <Bar dataKey="netPnl" fill="#d6b574" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#12161e] p-4 text-xs">
                  <h3 className="mb-2 text-xs font-mono uppercase tracking-wider text-[#d6b574]">
                    Expiry Day vs Non-Expiry
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { label: 'Expiry Days', d: detail.analytics.expirySplit.expiry },
                      { label: 'Non-Expiry', d: detail.analytics.expirySplit.nonExpiry },
                    ].map(({ label, d }) => (
                      <div key={label} className="rounded-lg bg-white/5 p-3">
                        <div className="text-[10px] font-mono uppercase text-[#8691a0]">{label}</div>
                        <div className={`mt-1 font-mono text-sm font-semibold ${d.netPnl >= 0 ? 'text-[#52b69c]' : 'text-[#dc7472]'}`}>
                          {fmtINR(d.netPnl)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#8691a0]">
                          {d.trades} trades · {d.trades ? ((d.wins / d.trades) * 100).toFixed(0) : 0}% win
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Methodology / Proof Note */}
            {run.notes && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#d6b574]/25 bg-[#d6b574]/8 px-4 py-3 text-xs text-[#e3d2ab]">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#d6b574]" />
                <span>{run.notes}</span>
              </div>
            )}

            {/* Trade-by-Trade Proof Ledger */}
            <div className="rounded-2xl border border-white/10 bg-[#12161e] p-4 md:p-5">
              <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-[#d6b574]">
                    Auditable Trade-by-Trade Proof Ledger ({filteredTrades.length})
                  </h3>
                  <p className="text-xs text-[#8691a0]">
                    Click any trade row to inspect exact indicator snapshots (`EMA`, `Supertrend`, `BB`, `RSI`, `CCI`, `Spot`, `IV`) at entry and exit.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search size={13} className="absolute left-2.5 top-2.5 text-[#8691a0]" />
                    <input
                      value={search}
                      onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                      placeholder="Date, strike, reason..."
                      className="rounded-lg border border-white/10 bg-[#0c0f14] py-1.5 pl-8 pr-3 text-xs text-white outline-none focus:border-[#d6b574]/60"
                    />
                  </div>
                  <div className="flex rounded-lg border border-white/10 bg-[#0c0f14] p-0.5 text-[11px]">
                    {(['all', 'wins', 'losses', 'expiry'] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => { setFilterMode(m); setPage(0); }}
                        className={`rounded-md px-2.5 py-1 capitalize transition-colors ${
                          filterMode === m ? 'bg-[#d6b574]/20 text-[#f1dca8]' : 'text-[#8691a0] hover:text-white'
                        }`}
                      >
                        {m === 'all' ? <span className="inline-flex items-center gap-1"><Filter size={10} />All</span> : m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-left text-xs">
                  <thead className="border-b border-white/10 font-mono text-[10px] uppercase tracking-wider text-[#8691a0]">
                    <tr>
                      <th className="py-2 pr-3">Date / Entry</th>
                      <th className="py-2 px-2">Exit (IST)</th>
                      <th className="py-2 px-2">Strikes (CE/PE)</th>
                      <th className="py-2 px-2 text-right">Entry Prem</th>
                      <th className="py-2 px-2 text-right">Exit Prem</th>
                      <th className="py-2 px-2 text-right">Gross</th>
                      <th className="py-2 px-2 text-right">Costs</th>
                      <th className="py-2 px-2 text-right">Net P&amp;L</th>
                      <th className="py-2 pl-2">Exit Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {pagedTrades.map((t) => {
                      const win = Number(t.net_pnl) > 0;
                      const expanded = expandedTrade === t.id;
                      return (
                        <React.Fragment key={t.id}>
                          <tr
                            onClick={() => setExpandedTrade(expanded ? null : t.id)}
                            className="cursor-pointer transition-colors hover:bg-white/5"
                          >
                            <td className="py-2 pr-3 font-mono text-[11px]">
                              <div className="text-white">{fmtIST(t.entry_ts)}</div>
                              {t.is_expiry_day && (
                                <span className="text-[9px] uppercase tracking-wider text-[#d6b574]">Expiry Day</span>
                              )}
                            </td>
                            <td className="py-2 px-2 font-mono text-[11px] text-[#9aa4b2]">{fmtIST(t.exit_ts)}</td>
                            <td className="py-2 px-2 font-mono text-[11px]">
                              {t.ce_strike ?? '—'} / {t.pe_strike ?? '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono">{Number(t.entry_price).toFixed(2)}</td>
                            <td className="py-2 px-2 text-right font-mono">{Number(t.exit_price).toFixed(2)}</td>
                            <td className="py-2 px-2 text-right font-mono text-[#9aa4b2]">{fmtINR(t.gross_pnl)}</td>
                            <td className="py-2 px-2 text-right font-mono text-[#8691a0]">
                              {fmtINR(Number(t.slippage_cost) + Number(t.charges_cost))}
                            </td>
                            <td className={`py-2 px-2 text-right font-mono font-semibold ${win ? 'text-[#52b69c]' : 'text-[#dc7472]'}`}>
                              <span className="inline-flex items-center gap-1">
                                {win ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                                {fmtINR(t.net_pnl)}
                              </span>
                            </td>
                            <td className="py-2 pl-2 font-mono text-[10px] uppercase text-[#cfd5de]">{t.exit_reason}</td>
                          </tr>
                          {expanded && (
                            <tr className="bg-[#0b0e13]">
                              <td colSpan={9} className="p-3">
                                <div className="grid gap-3 md:grid-cols-2 text-[11px] font-mono">
                                  <div className="rounded-lg border border-white/10 bg-[#12161e] p-3">
                                    <div className="mb-1.5 text-[10px] uppercase tracking-wider text-[#d6b574]">
                                      Entry Indicator Snapshot (proof at signal bar close)
                                    </div>
                                    <pre className="whitespace-pre-wrap text-[#cfd5de]">
                                      {JSON.stringify(t.entry_indicators, null, 2)}
                                    </pre>
                                  </div>
                                  <div className="rounded-lg border border-white/10 bg-[#12161e] p-3">
                                    <div className="mb-1.5 text-[10px] uppercase tracking-wider text-[#52b69c]">
                                      Exit Indicator Snapshot + Leg Prices
                                    </div>
                                    <div className="mb-2 text-[#9aa4b2]">
                                      CE: {t.ce_entry_price ?? '—'} → {t.ce_exit_price ?? '—'} · PE: {t.pe_entry_price ?? '—'} → {t.pe_exit_price ?? '—'}
                                    </div>
                                    <pre className="whitespace-pre-wrap text-[#cfd5de]">
                                      {JSON.stringify(t.exit_indicators, null, 2)}
                                    </pre>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="mt-4 flex items-center justify-between text-xs text-[#8691a0]">
                <span>
                  Page {page + 1} of {pageCount} ({filteredTrades.length} matching trades)
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={page === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="rounded-lg border border-white/10 px-3 py-1 disabled:opacity-40 hover:border-[#d6b574]/60"
                  >
                    Previous
                  </button>
                  <button
                    disabled={page + 1 >= pageCount}
                    onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                    className="rounded-lg border border-white/10 px-3 py-1 disabled:opacity-40 hover:border-[#d6b574]/60"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
