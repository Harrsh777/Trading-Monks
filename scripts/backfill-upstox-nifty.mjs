#!/usr/bin/env node
/**
 * Resumable Upstox Expired Options Backfill -> Supabase (public.tm_options_ohlc)
 *
 * Fetches EXACT FIXED expired NIFTY option contracts (e.g. ±1500 pts from spot!)
 * with full-day 5m candles (OHLC + Volume + OI) — NO Dhan ATM±10 rolling limit.
 *
 * Usage:
 *   # Test a single expiry first (fast, ~15-30s):
 *   node scripts/backfill-upstox-nifty.mjs --expiry 2026-11-23 --range 1500
 *
 *   # Backfill all expiries from a start date (e.g. H2 2026 or full archive from 2024-10-03):
 *   node scripts/backfill-upstox-nifty.mjs --from 2026-07-01 --to 2026-12-25 --range 1500
 *   node scripts/backfill-upstox-nifty.mjs --from 2024-10-03 --to 2026-12-25 --range 1000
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
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SERVICE_ROLE_KEY || '';
const UPSTOX_TOKEN = process.env.UPSTOX_ACCESS_TOKEN || '';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing Supabase URL or service role key in .env');
  process.exit(1);
}
if (!UPSTOX_TOKEN) {
  console.error('Missing UPSTOX_ACCESS_TOKEN in .env');
  process.exit(1);
}

const NIFTY_KEY = 'NSE_INDEX|Nifty 50';
const RANGE_PTS = Number(args.range || 1500);
const DELAY_MS = Number(args['delay-ms'] || 120);
const SINGLE_EXPIRY = typeof args.expiry === 'string' ? args.expiry : null;
const FROM_EXPIRY = typeof args.from === 'string' ? args.from : '2026-07-01';
const TO_EXPIRY = typeof args.to === 'string' ? args.to : '2026-12-31';
const INTERVAL = String(args.interval || '5minute');
const LOOKBACK_DAYS = Math.max(7, Math.min(60, Number(args.days || 14))); // 14 = weekly + bi-weekly, 30 = monthly
const TIMEFRAME = INTERVAL === '1minute' ? '1m' : INTERVAL === '15minute' ? '15m' : '5m';
const DRY_RUN = Boolean(args['dry-run']);
const FORCE = Boolean(args.force);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function upstoxGet(endpoint, attempt = 1) {
  let res;
  try {
    res = await fetch(`https://api.upstox.com${endpoint}`, {
      signal: AbortSignal.timeout(25000),
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${UPSTOX_TOKEN}`,
      },
    });
  } catch (err) {
    if (attempt <= 6) {
      const backoff = Math.min(30000, 2000 * Math.pow(2, attempt - 1));
      console.warn(`  [network retry ${attempt}/6] ${err.message} on ${endpoint}, waiting ${backoff}ms`);
      await sleep(backoff);
      return upstoxGet(endpoint, attempt + 1);
    }
    throw err;
  }
  if ((res.status === 429 || res.status >= 500) && attempt <= 6) {
    const backoff = Math.min(30000, 1000 * Math.pow(2, attempt));
    console.warn(`  [retry ${attempt}/6] HTTP ${res.status} on ${endpoint}, waiting ${backoff}ms`);
    await sleep(backoff);
    return upstoxGet(endpoint, attempt + 1);
  }
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Upstox HTTP ${res.status}: ${text.slice(0, 250)}`);
  }
  return JSON.parse(text);
}

async function sbFetch(endpoint, opts = {}, attempt = 1) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, {
      ...opts,
      signal: AbortSignal.timeout(25000),
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        ...(opts.headers || {}),
      },
    });
  } catch (err) {
    if (attempt <= 6) {
      const backoff = Math.min(30000, 2000 * Math.pow(2, attempt - 1));
      console.warn(`  [supabase retry ${attempt}/6] ${err.message}, waiting ${backoff}ms`);
      await sleep(backoff);
      return sbFetch(endpoint, opts, attempt + 1);
    }
    throw err;
  }
  if (res.status >= 500 && attempt <= 5) {
    const backoff = Math.min(20000, 1500 * attempt);
    await sleep(backoff);
    return sbFetch(endpoint, opts, attempt + 1);
  }
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Supabase ${endpoint} HTTP ${res.status}: ${t.slice(0, 250)}`);
  }
  return res;
}

async function getSpotForWindow(fromDate, toDate) {
  const d = await upstoxGet(
    `/v2/historical-candle/${encodeURIComponent(NIFTY_KEY)}/day/${toDate}/${fromDate}`
  );
  const candles = d?.data?.candles || [];
  if (candles.length === 0) return null;
  // Use average close of the window
  const closes = candles.map((c) => Number(c[4])).filter(Number.isFinite);
  if (closes.length === 0) return null;
  return closes.reduce((a, b) => a + b, 0) / closes.length;
}

async function loadSyncedKeys(expiryDate) {
  const set = new Set();
  const res = await sbFetch(
    `tm_sync_log?select=relative_strike,option_type&underlying=eq.NIFTY&expiry_flag=eq.WEEK&expiry_code=eq.1&timeframe=eq.${TIMEFRAME}&trade_date=eq.${expiryDate}&relative_strike=like.FX_*&status=in.(ok,empty)&limit=1000`
  );
  const rows = await res.json();
  for (const r of rows) set.add(`${r.relative_strike}|${r.option_type}`);
  return set;
}

function addDays(dateStr, delta) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

async function upsertCandles(rows) {
  const chunkSize = 500;
  for (let i = 0; i < rows.length; i += chunkSize) {
    await sbFetch(
      'tm_options_ohlc?on_conflict=underlying,expiry_flag,expiry_code,relative_strike,option_type,timeframe,ts',
      {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(rows.slice(i, i + chunkSize)),
      }
    );
  }
}

async function logSync(entry) {
  await sbFetch(
    'tm_sync_log?on_conflict=underlying,expiry_flag,expiry_code,relative_strike,option_type,timeframe,trade_date',
    {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([entry]),
    }
  );
}

async function main() {
  console.log(`Upstox Expired Options -> Supabase Backfill`);
  console.log(`  Range: ±${RANGE_PTS} pts around spot | Lookback: ${LOOKBACK_DAYS}d | Interval: ${TIMEFRAME} | Dry run: ${DRY_RUN}`);

  const expRes = await upstoxGet(
    `/v2/expired-instruments/expiries?instrument_key=${encodeURIComponent(NIFTY_KEY)}`
  );
  let expiries = (expRes?.data || []).sort();
  if (SINGLE_EXPIRY) {
    expiries = expiries.filter((e) => e === SINGLE_EXPIRY);
    if (expiries.length === 0) {
      console.error(`Expiry ${SINGLE_EXPIRY} not found in Upstox list.`);
      process.exit(1);
    }
  } else {
    expiries = expiries.filter((e) => e >= FROM_EXPIRY && e <= TO_EXPIRY);
  }

  console.log(`  Expiries to sync: ${expiries.length} (${expiries[0]} -> ${expiries[expiries.length - 1]})`);

  let grandTotal = 0;
  let grandErrors = 0;

  for (const expDate of expiries) {
    const windowFrom = addDays(expDate, -LOOKBACK_DAYS);
    const avgSpot = await getSpotForWindow(windowFrom, expDate);
    if (!avgSpot) {
      console.warn(`[skip] ${expDate}: could not fetch spot close`);
      continue;
    }

    const minStrike = Math.floor((avgSpot - RANGE_PTS) / 50) * 50;
    const maxStrike = Math.ceil((avgSpot + RANGE_PTS) / 50) * 50;

    const conRes = await upstoxGet(
      `/v2/expired-instruments/option/contract?instrument_key=${encodeURIComponent(NIFTY_KEY)}&expiry_date=${encodeURIComponent(expDate)}`
    );
    const allContracts = conRes?.data || [];
    const targetContracts = allContracts.filter((c) => {
      const sp = Number(c.strike_price);
      const t = String(c.instrument_type || '').toUpperCase();
      return (t === 'CE' || t === 'PE') && sp >= minStrike && sp <= maxStrike;
    });

    const synced = await loadSyncedKeys(expDate);
    console.log(
      `\n=== Expiry ${expDate} | Spot ~${Math.round(avgSpot)} | Strikes ${minStrike}..${maxStrike} (${targetContracts.length} contracts, ${synced.size} already synced) ===`
    );

    let expRows = 0;
    let done = 0;
    for (const c of targetContracts) {
      done++;
      const strike = Number(c.strike_price);
      const optType = String(c.instrument_type).toUpperCase();
      const relKey = `FX_${strike}`;

      if (!FORCE && synced.has(`${relKey}|${optType}`)) continue;

      try {
        const candleRes = await upstoxGet(
          `/v2/expired-instruments/historical-candle/${encodeURIComponent(c.instrument_key)}/${INTERVAL}/${expDate}/${windowFrom}`
        );
        const raw = candleRes?.data?.candles || [];
        const rows = raw.map((bar) => {
          // bar = [isoTimestamp, open, high, low, close, volume, oi]
          const tsMs = Date.parse(bar[0]);
          const ts = Math.floor(tsMs / 1000);
          const tradeDate = new Date((ts + 19800) * 1000).toISOString().slice(0, 10);
          return {
            underlying: 'NIFTY',
            expiry_flag: 'WEEK',
            expiry_code: 1,
            expiry_date: expDate,
            relative_strike: relKey,
            strike_price: strike,
            option_type: optType,
            timeframe: TIMEFRAME,
            trade_date: tradeDate,
            ts,
            open: Number(bar[1]),
            high: Number(bar[2]),
            low: Number(bar[3]),
            close: Number(bar[4]),
            volume: Math.round(Number(bar[5] ?? 0)),
            oi: Math.round(Number(bar[6] ?? 0)),
            iv: null,
            spot: null,
            is_expiry_day: tradeDate === expDate,
            source: 'upstox_expired',
          };
        });

        if (!DRY_RUN) {
          if (rows.length > 0) await upsertCandles(rows);
          await logSync({
            underlying: 'NIFTY',
            expiry_flag: 'WEEK',
            expiry_code: 1,
            relative_strike: relKey,
            option_type: optType,
            timeframe: TIMEFRAME,
            trade_date: expDate,
            candles_count: rows.length,
            status: rows.length > 0 ? 'ok' : 'empty',
            error_message: null,
          });
        }

        expRows += rows.length;
        grandTotal += rows.length;
        if (done % 15 === 0 || done === targetContracts.length) {
          console.log(`  [${done}/${targetContracts.length}] ${expDate} ${strike} ${optType}: +${rows.length} (expiry total: ${expRows})`);
        }
      } catch (err) {
        grandErrors++;
        console.error(`  [ERROR] ${expDate} ${strike} ${optType}: ${err.message}`);
      }

      if (DELAY_MS > 0) await sleep(DELAY_MS);
    }
  }

  console.log(`\n=== Upstox Backfill Complete ===`);
  console.log(`Total candles inserted/updated: ${grandTotal}`);
  console.log(`Total errors:                   ${grandErrors}`);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
