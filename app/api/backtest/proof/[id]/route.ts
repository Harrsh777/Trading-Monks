import { NextResponse } from 'next/server';

function getConfig() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SERVICE_ROLE_KEY || '').trim();
  return url && key ? { url, key } : null;
}

interface TradeRow {
  id: number;
  trade_date: string;
  entry_ts: number;
  exit_ts: number;
  net_pnl: number;
  gross_pnl: number;
  is_expiry_day: boolean;
  exit_reason: string;
  [key: string]: unknown;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const cfg = getConfig();
    if (!cfg) {
      return NextResponse.json({ success: false, error: 'Supabase not configured' }, { status: 500 });
    }

    const headers = {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      Accept: 'application/json',
    };

    const runRes = await fetch(
      `${cfg.url}/rest/v1/tm_backtest_runs?select=*&id=eq.${encodeURIComponent(id)}&limit=1`,
      { headers, cache: 'no-store' }
    );
    if (!runRes.ok) {
      return NextResponse.json({ success: false, error: `Failed to fetch run (${runRes.status})` }, { status: 500 });
    }
    const runRows = await runRes.json();
    const run = runRows[0];
    if (!run) {
      return NextResponse.json({ success: false, error: 'Backtest run not found' }, { status: 404 });
    }

    // Load all trades (paginated past 1000-row cap)
    const trades: TradeRow[] = [];
    const pageSize = 1000;
    let offset = 0;
    while (true) {
      const trRes = await fetch(
        `${cfg.url}/rest/v1/tm_backtest_trades?select=*&run_id=eq.${encodeURIComponent(id)}&order=entry_ts.asc&limit=${pageSize}&offset=${offset}`,
        { headers, cache: 'no-store' }
      );
      if (!trRes.ok) break;
      const batch = (await trRes.json()) as TradeRow[];
      trades.push(...batch);
      if (batch.length < pageSize || trades.length >= 10000) break;
      offset += pageSize;
    }

    // Build equity curve, drawdown curve, yearly breakdown, and expiry vs non-expiry split
    const initialCapital = Number(run.initial_capital || 100000);
    let equity = initialCapital;
    let peak = initialCapital;
    const equityCurve: { date: string; equity: number; drawdown: number; pnl: number }[] = [];
    const byYear: Record<string, { year: string; trades: number; wins: number; netPnl: number }> = {};
    const expirySplit = {
      expiry: { trades: 0, wins: 0, netPnl: 0 },
      nonExpiry: { trades: 0, wins: 0, netPnl: 0 },
    };
    const byExitReason: Record<string, { reason: string; trades: number; netPnl: number }> = {};

    for (const t of trades) {
      const pnl = Number(t.net_pnl || 0);
      equity += pnl;
      if (equity > peak) peak = equity;
      const dd = peak - equity;
      equityCurve.push({
        date: t.trade_date,
        equity: Math.round(equity * 100) / 100,
        drawdown: Math.round(dd * 100) / 100,
        pnl: Math.round(pnl * 100) / 100,
      });

      const yr = String(t.trade_date || '').slice(0, 4) || 'N/A';
      if (!byYear[yr]) byYear[yr] = { year: yr, trades: 0, wins: 0, netPnl: 0 };
      byYear[yr].trades += 1;
      if (pnl > 0) byYear[yr].wins += 1;
      byYear[yr].netPnl = Math.round((byYear[yr].netPnl + pnl) * 100) / 100;

      const bucket = t.is_expiry_day ? expirySplit.expiry : expirySplit.nonExpiry;
      bucket.trades += 1;
      if (pnl > 0) bucket.wins += 1;
      bucket.netPnl = Math.round((bucket.netPnl + pnl) * 100) / 100;

      const reason = String(t.exit_reason || 'OTHER');
      if (!byExitReason[reason]) byExitReason[reason] = { reason, trades: 0, netPnl: 0 };
      byExitReason[reason].trades += 1;
      byExitReason[reason].netPnl = Math.round((byExitReason[reason].netPnl + pnl) * 100) / 100;
    }

    return NextResponse.json({
      success: true,
      run,
      analytics: {
        equityCurve,
        byYear: Object.values(byYear).sort((a, b) => a.year.localeCompare(b.year)),
        expirySplit,
        byExitReason: Object.values(byExitReason),
      },
      trades,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load backtest details';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
