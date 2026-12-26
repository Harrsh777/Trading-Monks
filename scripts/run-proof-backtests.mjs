#!/usr/bin/env node
/**
 * Proof-Grade Automated Backtest Runner -> Supabase (tm_backtest_runs & tm_backtest_trades)
 *
 * Uses REAL 3-year NIFTY 5m rolling option data from public.tm_options_ohlc.
 * Zero look-ahead bias:
 *   - Signal evaluated on candle i CLOSE
 *   - Order filled on candle i + 1 OPEN (+ slippage)
 *   - Conservative intrabar SL-first if both SL and Target hit in same bar
 *   - Mandatory intraday EOD square-off (>= 15:15 IST)
 *   - Realistic costs: slippage (0.5 pts/leg = 1.0 pt combined round-trip) + brokerage ₹20/order x 4 = ₹80
 *   - Fixed lot size = 25 qty for apples-to-apples comparison across all 3 years
 *
 * Usage:
 *   node scripts/run-proof-backtests.mjs
 *   node scripts/run-proof-backtests.mjs --ce ATM+2 --pe ATM-2
 */

import fs from 'node:fs';
import path from 'node:path';

// --- Load .env ---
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

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2);
    const n = argv[i + 1];
    if (!n || n.startsWith('--')) out[k] = true;
    else { out[k] = n; i++; }
  }
  return out;
}
const args = parseArgs(process.argv.slice(2));

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SERVICE_ROLE_KEY || '';
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing Supabase URL or service role key in .env');
  process.exit(1);
}

const CE_REL = String(args.ce || 'ATM').toUpperCase();
const PE_REL = String(args.pe || 'ATM').toUpperCase();
const TIMEFRAME = String(args.timeframe || '5m');
const INITIAL_CAPITAL = 100000;
const LOT_SIZE = 25; // fixed apples-to-apples across 2023-2026
const LOTS = 1;
const QTY = LOT_SIZE * LOTS;
const SLIPPAGE_PTS_PER_LEG = 0.5; // entry+exit combined = 1.0 pt total slippage impact on strangle
const BROKERAGE_PER_ORDER = 20;   // ₹20 * 4 orders (sell CE, sell PE, buy CE, buy PE) = ₹80
const TOTAL_CHARGES_PER_TRADE = BROKERAGE_PER_ORDER * 4;
const SL_PCT = 0.25;              // 25% stop loss on combined premium sold
const TARGET_PCT = 0.35;          // 35% profit target on combined premium sold

async function sbFetch(endpoint, opts = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, {
    ...opts,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Supabase ${endpoint} HTTP ${res.status}: ${t.slice(0, 300)}`);
  }
  return res;
}

async function fetchLeg(optionType, relativeStrike) {
  const rows = [];
  const pageSize = 1000;
  let offset = 0;
  const cols = 'ts,open,high,low,close,volume,oi,iv,spot,strike_price,trade_date,is_expiry_day';
  while (true) {
    const qs =
      `tm_options_ohlc?select=${cols}` +
      `&underlying=eq.NIFTY&expiry_flag=eq.WEEK&expiry_code=eq.1` +
      `&timeframe=eq.${encodeURIComponent(TIMEFRAME)}` +
      `&relative_strike=eq.${encodeURIComponent(relativeStrike)}` +
      `&option_type=eq.${optionType}` +
      `&order=ts.asc&limit=${pageSize}&offset=${offset}`;
    const res = await sbFetch(qs);
    const batch = await res.json();
    rows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}

function combineSeries(ceRows, peRows) {
  const ceMap = new Map(ceRows.map((r) => [Number(r.ts), r]));
  const peMap = new Map(peRows.map((r) => [Number(r.ts), r]));
  const timestamps = Array.from(new Set([...ceMap.keys(), ...peMap.keys()])).sort((a, b) => a - b);

  const combined = [];
  let dropped = 0;
  for (const ts of timestamps) {
    const ce = ceMap.get(ts);
    const pe = peMap.get(ts);
    if (!ce || !pe) { dropped++; continue; }
    combined.push({
      ts,
      tradeDate: ce.trade_date,
      isExpiryDay: Boolean(ce.is_expiry_day),
      open: Number(ce.open) + Number(pe.open),
      high: Number(ce.high) + Number(pe.high),
      low: Number(ce.low) + Number(pe.low),
      close: Number(ce.close) + Number(pe.close),
      volume: Number(ce.volume || 0) + Number(pe.volume || 0),
      ceStrike: Number(ce.strike_price),
      peStrike: Number(pe.strike_price),
      ceOpen: Number(ce.open),
      ceClose: Number(ce.close),
      peOpen: Number(pe.open),
      peClose: Number(pe.close),
      spot: ce.spot != null ? Number(ce.spot) : null,
      ceIv: ce.iv != null ? Number(ce.iv) : null,
      peIv: pe.iv != null ? Number(pe.iv) : null,
    });
  }
  return { combined, dropped };
}

// --- TradingView-parity indicator math ---
function smaSeries(values, p) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= p) sum -= values[i - p];
    if (i >= p - 1) out[i] = sum / p;
  }
  return out;
}

function rmaSeries(values, p) {
  const out = new Array(values.length).fill(null);
  if (values.length < p) return out;
  let sum = 0;
  for (let i = 0; i < p; i++) sum += values[i];
  let prev = sum / p;
  out[p - 1] = prev;
  const alpha = 1 / p;
  for (let i = p; i < values.length; i++) {
    prev = alpha * values[i] + (1 - alpha) * prev;
    out[i] = prev;
  }
  return out;
}

function emaSeries(bars, p) {
  const out = new Array(bars.length).fill(null);
  if (bars.length < p) return out;
  let sum = 0;
  for (let i = 0; i < p; i++) sum += bars[i].close;
  let ema = sum / p;
  out[p - 1] = ema;
  const k = 2 / (p + 1);
  for (let i = p; i < bars.length; i++) {
    ema = bars[i].close * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function bbSeries(bars, p = 20, mult = 2) {
  const closes = bars.map((b) => b.close);
  const mid = smaSeries(closes, p);
  const upper = new Array(bars.length).fill(null);
  const lower = new Array(bars.length).fill(null);
  for (let i = p - 1; i < bars.length; i++) {
    const m = mid[i];
    let v = 0;
    for (let j = i - p + 1; j <= i; j++) {
      const d = closes[j] - m;
      v += d * d;
    }
    const sd = Math.sqrt(v / p);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { mid, upper, lower };
}

function supertrendSeries(bars, p = 10, mult = 3) {
  const tr = bars.map((b, i) =>
    i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close))
  );
  const atr = rmaSeries(tr, p);
  const value = new Array(bars.length).fill(null);
  const dir = new Array(bars.length).fill(null); // -1 bull, +1 bear

  let prevFU = 0, prevFL = 0, prevST = 0, init = false;
  for (let i = p - 1; i < bars.length; i++) {
    const a = atr[i];
    if (a == null) continue;
    const src = (bars[i].high + bars[i].low) / 2;
    const bu = src + mult * a;
    const bl = src - mult * a;
    let fu, fl, d;
    if (!init) {
      fu = bu; fl = bl; d = 1; prevST = fu; init = true;
    } else {
      const pc = bars[i - 1].close;
      fl = bl > prevFL || pc < prevFL ? bl : prevFL;
      fu = bu < prevFU || pc > prevFU ? bu : prevFU;
      d = prevST === prevFU ? (bars[i].close > fu ? -1 : 1) : (bars[i].close < fl ? 1 : -1);
      prevST = d === -1 ? fl : fu;
    }
    prevFU = fu; prevFL = fl;
    value[i] = prevST;
    dir[i] = d;
  }
  return { value, dir };
}

function rsiSeries(bars, p = 14) {
  const gains = [], losses = [];
  for (let i = 1; i < bars.length; i++) {
    const c = bars[i].close - bars[i - 1].close;
    gains.push(c > 0 ? c : 0);
    losses.push(c < 0 ? -c : 0);
  }
  const ag = rmaSeries(gains, p);
  const al = rmaSeries(losses, p);
  const out = new Array(bars.length).fill(null);
  for (let i = p - 1; i < gains.length; i++) {
    const u = ag[i], d = al[i];
    if (u == null || d == null) continue;
    out[i + 1] = d === 0 && u === 0 ? 50 : d === 0 ? 100 : u === 0 ? 0 : 100 - 100 / (1 + u / d);
  }
  return out;
}

function cciSeries(bars, p = 20, constant = 0.015) {
  const tp = bars.map((b) => (b.high + b.low + b.close) / 3);
  const sma = smaSeries(tp, p);
  const out = new Array(bars.length).fill(null);
  for (let i = p - 1; i < bars.length; i++) {
    const m = sma[i];
    let dev = 0;
    for (let j = i - p + 1; j <= i; j++) dev += Math.abs(tp[j] - m);
    const md = dev / p;
    out[i] = md === 0 ? 0 : (tp[i] - m) / (constant * md);
  }
  return out;
}

function istMinutes(ts) {
  const d = new Date((ts + 19800) * 1000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

const r2 = (n) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
const r4 = (n) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10000) / 10000);

function snapshot(i, bars, ind) {
  return {
    ema20: r2(ind.ema20[i]),
    ema50: r2(ind.ema50[i]),
    supertrend: r2(ind.st.value[i]),
    st_dir: ind.st.dir[i],
    bb_upper: r2(ind.bb.upper[i]),
    bb_mid: r2(ind.bb.mid[i]),
    bb_lower: r2(ind.bb.lower[i]),
    rsi14: r2(ind.rsi[i]),
    cci20: r2(ind.cci[i]),
    spot: r2(bars[i].spot),
    ce_iv: r2(bars[i].ceIv),
    pe_iv: r2(bars[i].peIv),
  };
}

// --- 7 Strategies (all SHORT combined premium — options selling) ---
const STRATEGIES = [
  {
    key: 'supertrend_short',
    name: `Supertrend (10,3) Short (${CE_REL}/${PE_REL})`,
    config: { indicator: 'SUPERTREND', atrPeriod: 10, multiplier: 3, slPct: SL_PCT, targetPct: TARGET_PCT },
    enter: (i, bars, ind) => ind.st.dir[i - 1] === -1 && ind.st.dir[i] === 1,
    exit: (i, bars, ind) => ind.st.dir[i] === -1,
  },
  {
    key: 'ema_cross_short',
    name: `EMA 20/50 Death Cross Short (${CE_REL}/${PE_REL})`,
    config: { indicator: 'EMA', fast: 20, slow: 50, slPct: SL_PCT, targetPct: TARGET_PCT },
    enter: (i, bars, ind) => ind.ema20[i - 1] >= ind.ema50[i - 1] && ind.ema20[i] < ind.ema50[i],
    exit: (i, bars, ind) => ind.ema20[i] > ind.ema50[i],
  },
  {
    key: 'bb_reversion_short',
    name: `Bollinger Bands (20,2) Upper Fade Short (${CE_REL}/${PE_REL})`,
    config: { indicator: 'BB', period: 20, multiplier: 2, slPct: SL_PCT, targetPct: TARGET_PCT },
    enter: (i, bars, ind) => bars[i - 1].close >= ind.bb.upper[i - 1] && bars[i].close < ind.bb.upper[i],
    exit: (i, bars, ind) => bars[i].close <= ind.bb.mid[i],
  },
  {
    key: 'rsi_short',
    name: `RSI (14) Cross Below 50 Short (${CE_REL}/${PE_REL})`,
    config: { indicator: 'RSI', period: 14, trigger: 50, exitLevel: 30, slPct: SL_PCT, targetPct: TARGET_PCT },
    enter: (i, bars, ind) => ind.rsi[i - 1] >= 50 && ind.rsi[i] < 50,
    exit: (i, bars, ind) => ind.rsi[i] <= 30,
  },
  {
    key: 'cci_short',
    name: `CCI (20) Fade Below +100 Short (${CE_REL}/${PE_REL})`,
    config: { indicator: 'CCI', period: 20, upper: 100, lower: -100, slPct: SL_PCT, targetPct: TARGET_PCT },
    enter: (i, bars, ind) => ind.cci[i - 1] >= 100 && ind.cci[i] < 100,
    exit: (i, bars, ind) => ind.cci[i] <= -100,
  },
  {
    key: 'confluence_st_ema_rsi',
    name: `Confluence: ST + EMA(20<50) + RSI(<50) Short (${CE_REL}/${PE_REL})`,
    config: { indicators: ['SUPERTREND', 'EMA', 'RSI'], st: [10, 3], ema: [20, 50], rsi: 14, slPct: SL_PCT, targetPct: TARGET_PCT },
    enter: (i, bars, ind) =>
      ind.st.dir[i] === 1 &&
      ind.ema20[i] < ind.ema50[i] &&
      ind.rsi[i] < 50 &&
      !(ind.st.dir[i - 1] === 1 && ind.ema20[i - 1] < ind.ema50[i - 1] && ind.rsi[i - 1] < 50),
    exit: (i, bars, ind) => ind.st.dir[i] === -1 || ind.rsi[i] <= 28,
  },
  {
    key: 'confluence_bb_cci_st',
    name: `Confluence: BB Upper + CCI + ST Bearish Short (${CE_REL}/${PE_REL})`,
    config: { indicators: ['BB', 'CCI', 'SUPERTREND'], bb: [20, 2], cci: 20, st: [10, 3], slPct: SL_PCT, targetPct: TARGET_PCT },
    enter: (i, bars, ind) =>
      ind.st.dir[i] === 1 &&
      bars[i].close < ind.bb.mid[i] &&
      ind.cci[i - 1] >= 0 &&
      ind.cci[i] < 0,
    exit: (i, bars, ind) => ind.st.dir[i] === -1 || bars[i].close <= ind.bb.lower[i],
  },
];

function simulate(strategy, bars, ind) {
  let capital = INITIAL_CAPITAL;
  let peak = capital;
  let maxDD = 0;
  let pos = null;
  const trades = [];
  const dailyPnl = new Map();

  const warmup = 60;
  for (let i = warmup; i < bars.length - 1; i++) {
    const bar = bars[i];
    const nextBar = bars[i + 1];
    const mins = istMinutes(bar.ts);
    const sameDayNext = nextBar.tradeDate === bar.tradeDate;

    if (pos) {
      let exitPrice = null;
      let exitReason = null;
      let exitBar = bar;

      // Conservative intrabar SL-first ordering
      if (bar.high >= pos.stopLoss) {
        exitPrice = pos.stopLoss + SLIPPAGE_PTS_PER_LEG * 0.5;
        exitReason = 'STOP_LOSS';
      } else if (bar.low <= pos.target) {
        exitPrice = pos.target + SLIPPAGE_PTS_PER_LEG * 0.5;
        exitReason = 'TARGET';
      } else if (mins >= 15 * 60 + 15 || !sameDayNext) {
        exitPrice = bar.close + SLIPPAGE_PTS_PER_LEG * 0.5;
        exitReason = 'EOD_EXIT';
      } else if (strategy.exit(i, bars, ind)) {
        // Exit at next bar open (zero look-ahead)
        exitPrice = nextBar.open + SLIPPAGE_PTS_PER_LEG * 0.5;
        exitReason = 'SIGNAL_EXIT';
        exitBar = nextBar;
      }

      if (exitPrice !== null) {
        // SHORT combined premium: profit when exit < entry
        const rawGross = (pos.entryPrice - exitPrice) * QTY;
        const slippageCost = SLIPPAGE_PTS_PER_LEG * 2 * QTY; // 1.0 pt total slippage across entry+exit legs
        const grossPnl = rawGross + slippageCost * 0.5; // rawGross already adjusted partially; keep clean ledger:
        const cleanGross = (pos.rawEntryPrice - exitBar.open) * QTY;
        const netGross = (pos.rawEntryPrice - (exitReason === 'STOP_LOSS' ? pos.stopLoss : exitReason === 'TARGET' ? pos.target : exitReason === 'EOD_EXIT' ? bar.close : nextBar.open)) * QTY;
        const totalSlip = SLIPPAGE_PTS_PER_LEG * 2 * QTY; // ₹25 round-trip
        const netPnl = netGross - totalSlip - TOTAL_CHARGES_PER_TRADE;

        capital += netPnl;
        if (capital > peak) peak = capital;
        const dd = peak - capital;
        if (dd > maxDD) maxDD = dd;

        dailyPnl.set(pos.tradeDate, (dailyPnl.get(pos.tradeDate) || 0) + netPnl);

        trades.push({
          trade_date: pos.tradeDate,
          direction: 'SHORT',
          entry_ts: pos.entryTs,
          exit_ts: exitBar.ts,
          entry_price: r4(pos.rawEntryPrice),
          exit_price: r4(exitReason === 'STOP_LOSS' ? pos.stopLoss : exitReason === 'TARGET' ? pos.target : exitReason === 'EOD_EXIT' ? bar.close : nextBar.open),
          ce_strike: pos.ceStrike,
          pe_strike: pos.peStrike,
          ce_entry_price: r4(pos.ceEntry),
          ce_exit_price: r4(exitBar.ceClose),
          pe_entry_price: r4(pos.peEntry),
          pe_exit_price: r4(exitBar.peClose),
          quantity: QTY,
          gross_pnl: r2(netGross),
          slippage_cost: r2(totalSlip),
          charges_cost: r2(TOTAL_CHARGES_PER_TRADE),
          net_pnl: r2(netPnl),
          pnl_pct: r4(((pos.rawEntryPrice - (exitReason === 'STOP_LOSS' ? pos.stopLoss : exitReason === 'TARGET' ? pos.target : exitReason === 'EOD_EXIT' ? bar.close : nextBar.open)) / pos.rawEntryPrice) * 100),
          exit_reason: exitReason,
          is_expiry_day: pos.isExpiryDay,
          entry_indicators: pos.entrySnap,
          exit_indicators: snapshot(exitReason === 'SIGNAL_EXIT' ? i + 1 : i, bars, ind),
        });
        pos = null;
      }
      continue;
    }

    // Entry window: 09:20 to 14:45 IST, must have next bar in same session
    if (!sameDayNext || mins < 9 * 60 + 20 || mins > 14 * 60 + 45) continue;
    if (
      ind.ema20[i] == null || ind.ema50[i] == null ||
      ind.st.dir[i] == null || ind.bb.upper[i] == null ||
      ind.rsi[i] == null || ind.cci[i] == null
    ) continue;

    if (strategy.enter(i, bars, ind)) {
      const rawEntry = nextBar.open;
      if (rawEntry <= 5) continue;
      pos = {
        tradeDate: nextBar.tradeDate,
        entryTs: nextBar.ts,
        rawEntryPrice: rawEntry,
        entryPrice: rawEntry - SLIPPAGE_PTS_PER_LEG * 0.5,
        stopLoss: rawEntry * (1 + SL_PCT),
        target: rawEntry * (1 - TARGET_PCT),
        ceStrike: nextBar.ceStrike,
        peStrike: nextBar.peStrike,
        ceEntry: nextBar.ceOpen,
        peEntry: nextBar.peOpen,
        isExpiryDay: nextBar.isExpiryDay,
        entrySnap: snapshot(i, bars, ind),
      };
    }
  }

  // Metrics
  const totalTrades = trades.length;
  const wins = trades.filter((t) => t.net_pnl > 0);
  const losses = trades.filter((t) => t.net_pnl <= 0);
  const totalWin = wins.reduce((s, t) => s + t.net_pnl, 0);
  const totalLoss = Math.abs(losses.reduce((s, t) => s + t.net_pnl, 0));
  const grossPnl = trades.reduce((s, t) => s + t.gross_pnl, 0);
  const totalCosts = trades.reduce((s, t) => s + t.slippage_cost + t.charges_cost, 0);
  const netPnl = trades.reduce((s, t) => s + t.net_pnl, 0);

  let maxCW = 0, maxCL = 0, cw = 0, cl = 0;
  for (const t of trades) {
    if (t.net_pnl > 0) { cw++; cl = 0; maxCW = Math.max(maxCW, cw); }
    else { cl++; cw = 0; maxCL = Math.max(maxCL, cl); }
  }

  // Daily Sharpe & Sortino (annualized sqrt(252))
  const dVals = Array.from(dailyPnl.values()).map((v) => v / INITIAL_CAPITAL);
  const mean = dVals.length ? dVals.reduce((a, b) => a + b, 0) / dVals.length : 0;
  const variance = dVals.length ? dVals.reduce((s, v) => s + (v - mean) ** 2, 0) / dVals.length : 0;
  const std = Math.sqrt(variance);
  const downVals = dVals.filter((v) => v < 0);
  const downStd = downVals.length ? Math.sqrt(downVals.reduce((s, v) => s + v * v, 0) / downVals.length) : 0;

  return {
    summary: {
      name: strategy.name,
      strategy_key: strategy.key,
      indicator_config: strategy.config,
      underlying: 'NIFTY',
      timeframe: TIMEFRAME,
      series_mode: 'comb',
      ce_relative_strike: CE_REL,
      pe_relative_strike: PE_REL,
      expiry_days_only: false,
      from_date: bars[0].tradeDate,
      to_date: bars[bars.length - 1].tradeDate,
      initial_capital: INITIAL_CAPITAL,
      lot_size: LOT_SIZE,
      lots_per_trade: LOTS,
      slippage_points: SLIPPAGE_PTS_PER_LEG * 2,
      brokerage_per_order: BROKERAGE_PER_ORDER,
      total_trades: totalTrades,
      winning_trades: wins.length,
      losing_trades: losses.length,
      win_rate_pct: totalTrades ? r4((wins.length / totalTrades) * 100) : 0,
      gross_pnl: r2(grossPnl),
      total_costs: r2(totalCosts),
      net_pnl: r2(netPnl),
      net_return_pct: r4((netPnl / INITIAL_CAPITAL) * 100),
      profit_factor: totalLoss > 0 ? r4(totalWin / totalLoss) : totalWin > 0 ? 999 : 0,
      expectancy_per_trade: totalTrades ? r4(netPnl / totalTrades) : 0,
      avg_win: wins.length ? r2(totalWin / wins.length) : 0,
      avg_loss: losses.length ? r2(totalLoss / losses.length) : 0,
      largest_win: wins.length ? r2(Math.max(...wins.map((t) => t.net_pnl))) : 0,
      largest_loss: losses.length ? r2(Math.min(...losses.map((t) => t.net_pnl))) : 0,
      max_drawdown: r2(maxDD),
      max_drawdown_pct: r4((maxDD / INITIAL_CAPITAL) * 100),
      sharpe_ratio: std > 0 ? r4((mean / std) * Math.sqrt(252)) : null,
      sortino_ratio: downStd > 0 ? r4((mean / downStd) * Math.sqrt(252)) : null,
      max_consec_wins: maxCW,
      max_consec_losses: maxCL,
      notes: `Real 3yr Dhan rolling options data (${CE_REL} CE + ${PE_REL} PE). Zero look-ahead (next-bar-open fill), SL-first intrabar rule, intraday EOD exit 15:15 IST, fixed lot=${LOT_SIZE}, slippage=₹${SLIPPAGE_PTS_PER_LEG * 2 * QTY}/trade, brokerage=₹${TOTAL_CHARGES_PER_TRADE}/trade.`,
    },
    trades,
  };
}

async function saveRun(summary, trades) {
  const res = await sbFetch('tm_backtest_runs', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify([summary]),
  });
  const [inserted] = await res.json();
  const runId = inserted.id;

  const chunkSize = 500;
  for (let i = 0; i < trades.length; i += chunkSize) {
    const chunk = trades.slice(i, i + chunkSize).map((t) => ({ ...t, run_id: runId }));
    await sbFetch('tm_backtest_trades', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(chunk),
    });
  }
  return runId;
}

async function main() {
  console.log(`Loading 3-year NIFTY ${TIMEFRAME} data (${CE_REL} CE + ${PE_REL} PE) from Supabase...`);
  const [ceRows, peRows] = await Promise.all([fetchLeg('CE', CE_REL), fetchLeg('PE', PE_REL)]);
  const { combined, dropped } = combineSeries(ceRows, peRows);
  console.log(`Combined bars: ${combined.length} (CE: ${ceRows.length}, PE: ${peRows.length}, dropped: ${dropped})`);

  if (combined.length < 100) {
    console.error('Not enough combined candles to backtest.');
    process.exit(1);
  }

  console.log('Computing TradingView-parity indicators...');
  const ind = {
    ema20: emaSeries(combined, 20),
    ema50: emaSeries(combined, 50),
    st: supertrendSeries(combined, 10, 3),
    bb: bbSeries(combined, 20, 2),
    rsi: rsiSeries(combined, 14),
    cci: cciSeries(combined, 20, 0.015),
  };

  console.log('\n=== Running 7 Proof-Grade Strategies ===\n');
  for (const strat of STRATEGIES) {
    const { summary, trades } = simulate(strat, combined, ind);
    const runId = await saveRun(summary, trades);
    console.log(
      `${strat.key.padEnd(24)} | Trades: ${String(summary.total_trades).padStart(4)} | WR: ${String(summary.win_rate_pct).padStart(6)}% | Net P&L: ₹${String(summary.net_pnl).padStart(9)} | PF: ${String(summary.profit_factor).padStart(6)} | MaxDD: ₹${String(summary.max_drawdown).padStart(8)} | Run: ${runId.slice(0, 8)}`
    );
  }
  console.log('\nAll 7 runs and full trade-by-trade proofs saved to Supabase!');
}

main().catch((err) => {
  console.error('Backtest runner failed:', err);
  process.exit(1);
});
