import Link from 'next/link';
import { ArrowRight, BarChart3, LineChart, ShieldCheck } from 'lucide-react';

export default function BacktestChooserPage() {
  return (
    <main className="min-h-screen bg-[#0c0f14] text-[#ece8df] flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-4xl space-y-8">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.18em] text-[#d6b574]">
            <ShieldCheck size={14} /> Trading Monks · NIFTY Options Lab
          </div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
            Choose Backtesting Mode
          </h1>
          <p className="text-sm text-[#8e98a6]">
            Powered by 3 years of real NIFTY 5-minute options data stored in Supabase.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <Link
            href="/backtest/options"
            className="group rounded-2xl border border-white/10 bg-[#12161e] p-7 transition-all hover:border-[#d6b574]/50 hover:bg-[#161b24]"
          >
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#d6b574]/15 text-[#f1dca8]">
              <LineChart size={22} />
            </div>
            <h2 className="text-xl font-semibold text-white">Manual Testing Lab</h2>
            <p className="mt-2 text-sm text-[#8e98a6]">
              Explore historical dates, expiries, ATM± and exact strikes on a synchronized CE + PE
              combined chart with Candles/Line toggle and custom TradingView-parity indicators.
            </p>
            <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#d6b574] group-hover:translate-x-0.5 transition-transform">
              Open Manual Lab <ArrowRight size={15} />
            </div>
          </Link>

          <Link
            href="/backtest/automated"
            className="group rounded-2xl border border-white/10 bg-[#12161e] p-7 transition-all hover:border-[#52b69c]/50 hover:bg-[#161b24]"
          >
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#52b69c]/15 text-[#52b69c]">
              <BarChart3 size={22} />
            </div>
            <h2 className="text-xl font-semibold text-white">Automated Proof Dashboard</h2>
            <p className="mt-2 text-sm text-[#8e98a6]">
              Inspect verified 3-year strategy runs with equity curves, year-by-year P&amp;L,
              expiry-day breakdown, and trade-by-trade indicator proof snapshots.
            </p>
            <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#52b69c] group-hover:translate-x-0.5 transition-transform">
              Open Automated Proof <ArrowRight size={15} />
            </div>
          </Link>
        </div>
      </div>
    </main>
  );
}
