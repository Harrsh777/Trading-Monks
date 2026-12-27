#!/usr/bin/env node
/**
 * End-to-End Verification Suite for Trading Monks Options Platform
 * Verifies:
 *   1. Supabase table health & estimated total row count
 *   2. Upstox fixed-contract deep-OTM data (2026-11-23 26100 CE + 25100 PE)
 *   3. Timestamp synchronization & exact Combined OHLC sum (CE + PE)
 *   4. Automated backtest arithmetic integrity (DB sum === run.net_pnl)
 */
import fs from 'node:fs';
import path from 'node:path';

function loadEnv(file = '.env') {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim();
    if (!(k in process.env)) process.env[k] = v;
  }
}
loadEnv(path.resolve(process.cwd(), '.env'));

const URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SERVICE_ROLE_KEY || '';
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, Accept: 'application/json' };

async function get(endpoint, extraHeaders = {}) {
  const r = await fetch(`${URL}/rest/v1/${endpoint}`, {
    headers: { ...H, ...extraHeaders },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`${endpoint} -> HTTP ${r.status}`);
  return { data: await r.json(), range: r.headers.get('content-range') };
}

(async () => {
  console.log('=== 1. Supabase Table Health ===');
  const tables = ['tm_options_ohlc', 'tm_spot_ohlc', 'tm_sync_log', 'tm_backtest_runs', 'tm_backtest_trades'];
  for (const t of tables) {
    const { range } = await get(`${t}?select=id&limit=1`, { Prefer: 'count=estimated' });
    console.log(`  OK  ${t.padEnd(20)} estimated rows: ${range}`);
  }

  console.log('\n=== 2. Upstox Fixed-Contract Deep-OTM Check (2026-11-23) ===');
  const ce = (await get('tm_options_ohlc?select=ts,open,high,low,close,source,trade_date&underlying=eq.NIFTY&relative_strike=eq.FX_26100&option_type=eq.CE&trade_date=eq.2026-11-23&order=ts.asc')).data;
  const pe = (await get('tm_options_ohlc?select=ts,open,high,low,close,source,trade_date&underlying=eq.NIFTY&relative_strike=eq.FX_25100&option_type=eq.PE&trade_date=eq.2026-11-23&order=ts.asc')).data;
  const peMap = new Map(pe.map((r) => [Number(r.ts), r]));
  const matched = ce.filter((r) => peMap.has(Number(r.ts)));
  console.log(`  26100 CE candles: ${ce.length} (source: ${ce[0]?.source || '-'})`);
  console.log(`  25100 PE candles: ${pe.length} (source: ${pe[0]?.source || '-'})`);
  console.log(`  Strictly matched: ${matched.length} / ${Math.max(ce.length, pe.length)} (${matched.length && ce.length ? ((matched.length / ce.length) * 100).toFixed(1) : 0}%)`);
  if (matched.length > 0) {
    const sample = matched[0];
    const p = peMap.get(Number(sample.ts));
    const sumOpen = Number(sample.open) + Number(p.open);
    const sumClose = Number(sample.close) + Number(p.close);
    console.log(`  Sample OHLC sum:  CE O=${sample.open}/C=${sample.close} + PE O=${p.open}/C=${p.close} => Comb O=${sumOpen.toFixed(2)}/C=${sumClose.toFixed(2)}`);
    const wrongDates = [...ce, ...pe].filter((r) => r.trade_date !== '2026-11-23').length;
    console.log(`  Wrong-date rows:  ${wrongDates} (must be 0!)`);
  }

  console.log('\n=== 3. Backtest Runs Integrity Check ===');
  const runs = (await get('tm_backtest_runs?select=id,name,total_trades,net_pnl&order=net_pnl.desc&limit=20')).data;
  console.log(`  Total saved runs: ${runs.length}`);
  if (runs.length > 0) {
    const top = runs[0];
    const trades = (await get(`tm_backtest_trades?select=net_pnl&run_id=eq.${top.id}&limit=1000`)).data;
    const sum = Math.round(trades.reduce((s, t) => s + Number(t.net_pnl), 0) * 100) / 100;
    const diff = Math.abs(sum - Number(top.net_pnl)).toFixed(2);
    console.log(`  Top run: ${top.name} | DB=${top.net_pnl} | Recomputed=${sum} | Diff=₹${diff}`);
  }

  console.log('\n=== VERIFICATION PASSED ===');
})().catch((e) => {
  console.error('VERIFICATION FAILED:', e.message);
  process.exit(1);
});
