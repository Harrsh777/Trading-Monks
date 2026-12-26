#!/usr/bin/env node
/**
 * Resumable DhanHQ 3-Year Historical NIFTY Rolling Options Backfill -> Supabase
 *
 * Usage:
 *   node scripts/backfill-dhan-nifty.mjs --limit-days 5              # quick smoke test (last 5 weekdays)
 *   node scripts/backfill-dhan-nifty.mjs --from 2023-12-26 --to 2026-12-25 --interval 5 --strikes ATM
 *   node scripts/backfill-dhan-nifty.mjs --from 2023-12-26 --to 2026-12-25 --interval 5 --strikes ATM,ATM+1,ATM-1
 *
 * Auth token resolution order:
 *   1. --token <jwt> CLI flag
 *   2. DHAN_ACCESS_TOKEN in .env / process.env
 */

import fs from 'node:fs';
import path from 'node:path';

// --- Minimal .env loader (no extra dependency) ---
function loadEnvFile(envPath = '.env') {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.resolve(process.cwd(), '.env'));

// --- CLI args ---
function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SERVICE_ROLE_KEY || '';
const DHAN_TOKEN =
  (typeof args.token === 'string' ? args.token : '') || process.env.DHAN_ACCESS_TOKEN || '';

const UNDERLYING = 'NIFTY';
const SECURITY_ID = '13'; // NIFTY 50 Index
const EXCHANGE_SEGMENT = 'NSE_FNO';
const INSTRUMENT = 'OPTIDX';

const INTERVAL = String(args.interval || '5'); // '1' | '5' | '15' | '25' | '60'
const TIMEFRAME = `${INTERVAL}m`;
const EXPIRY_FLAG = String(args['expiry-flag'] || 'WEEK').toUpperCase(); // WEEK | MONTH
const EXPIRY_CODE = Number(args['expiry-code'] || 1);
const STRIKES = String(args.strikes || 'ATM')
  .split(',')
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);
const OPTION_TYPES = ['CALL', 'PUT'];
const DELAY_MS = Number(args['delay-ms'] || 350);
const DRY_RUN = Boolean(args['dry-run']);
const LIMIT_DAYS = args['limit-days'] ? Number(args['limit-days']) : null;

const TODAY = new Date();
const defaultTo = TODAY.toISOString().slice(0, 10);
const defaultFromDate = new Date(TODAY);
defaultFromDate.setUTCFullYear(defaultFromDate.getUTCFullYear() - 3);
const defaultFrom = defaultFromDate.toISOString().slice(0, 10);

const FROM_DATE = String(args.from || defaultFrom);
const TO_DATE = String(args.to || defaultTo);

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}
if (!DHAN_TOKEN) {
  console.error(
    'Missing Dhan access token. Pass --token <jwt> or set DHAN_ACCESS_TOKEN in .env.'
  );
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getWeekdays(fromStr, toStr) {
  const out = [];
  const cur = new Date(`${fromStr}T00:00:00Z`);
  const end = new Date(`${toStr}T00:00:00Z`);
  while (cur <= end) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      out.push(cur.toISOString().slice(0, 10));
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

/**
 * Rough expiry-day flag (NIFTY weekly expiry was Thursday prior to 2025-09-01, Tuesday after).
 * Note: holiday shifts can move expiry 1 day earlier; adjust later if exact calendar table is loaded.
 */
function isApproxExpiryDay(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const dow = d.getUTCDay(); // 2 = Tue, 4 = Thu
  if (EXPIRY_FLAG === 'WEEK') {
    return dateStr < '2025-09-01' ? dow === 4 : dow === 2;
  }
  // MONTH: check if last target weekday of month
  const targetDow = dateStr < '2025-09-01' ? 4 : 2;
  if (dow !== targetDow) return false;
  const nextWeek = new Date(d);
  nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);
  return nextWeek.getUTCMonth() !== d.getUTCMonth();
}

async function supabaseFetch(endpoint, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, {
    ...options,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase ${endpoint} HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
  return res;
}

async function loadAlreadySyncedSet() {
  const synced = new Set();
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const qs = new URLSearchParams({
      select: 'trade_date,relative_strike,option_type,status',
      underlying: `eq.${UNDERLYING}`,
      expiry_flag: `eq.${EXPIRY_FLAG}`,
      expiry_code: `eq.${EXPIRY_CODE}`,
      timeframe: `eq.${TIMEFRAME}`,
      trade_date: `gte.${FROM_DATE}`,
      status: 'in.(ok,empty)',
    });
    // Also upper bound
    const url = `tm_sync_log?${qs.toString()}&trade_date=lte.${TO_DATE}&order=id.asc&limit=${pageSize}&offset=${offset}`;
    const res = await supabaseFetch(url);
    const rows = await res.json();
    for (const r of rows) {
      synced.add(`${r.trade_date}|${r.relative_strike}|${r.option_type}`);
    }
    if (rows.length < pageSize) break;
    offset += pageSize;
  }

  return synced;
}

async function fetchDhanRolling(dateStr, relativeStrike, drvOptionType, attempt = 1) {
  const res = await fetch('https://api.dhan.co/v2/charts/rollingoption', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'access-token': DHAN_TOKEN,
    },
    body: JSON.stringify({
      exchangeSegment: EXCHANGE_SEGMENT,
      interval: INTERVAL,
      securityId: SECURITY_ID,
      instrument: INSTRUMENT,
      expiryFlag: EXPIRY_FLAG,
      expiryCode: String(EXPIRY_CODE),
      strike: relativeStrike,
      drvOptionType,
      requiredData: ['open', 'high', 'low', 'close', 'iv', 'volume', 'oi', 'spot', 'strike'],
      fromDate: dateStr,
      toDate: dateStr,
    }),
  });

  if ((res.status === 429 || res.status >= 500) && attempt <= 4) {
    const backoff = 1000 * Math.pow(2, attempt);
    console.warn(`  [retry ${attempt}] ${dateStr} ${relativeStrike} ${drvOptionType} -> HTTP ${res.status}, waiting ${backoff}ms`);
    await sleep(backoff);
    return fetchDhanRolling(dateStr, relativeStrike, drvOptionType, attempt + 1);
  }

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Dhan HTTP ${res.status}: ${text.slice(0, 250)}`);
  }

  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Invalid JSON from Dhan: ${text.slice(0, 200)}`);
  }

  const sideKey = drvOptionType === 'CALL' ? 'ce' : 'pe';
  const series = json?.data?.[sideKey];
  if (!series || !Array.isArray(series.timestamp) || series.timestamp.length === 0) {
    return [];
  }

  const optType = drvOptionType === 'CALL' ? 'CE' : 'PE';
  const expiryDay = isApproxExpiryDay(dateStr);
  const rows = [];

  for (let i = 0; i < series.timestamp.length; i++) {
    const ts = Number(series.timestamp[i]);
    const strikePrice = Number(series.strike?.[i] ?? 0);
    const open = Number(series.open?.[i] ?? 0);
    const high = Number(series.high?.[i] ?? 0);
    const low = Number(series.low?.[i] ?? 0);
    const close = Number(series.close?.[i] ?? 0);
    if (!Number.isFinite(ts) || ts <= 0 || !Number.isFinite(strikePrice)) continue;

    rows.push({
      underlying: UNDERLYING,
      expiry_flag: EXPIRY_FLAG,
      expiry_code: EXPIRY_CODE,
      expiry_date: expiryDay ? dateStr : null,
      relative_strike: relativeStrike,
      strike_price: strikePrice,
      option_type: optType,
      timeframe: TIMEFRAME,
      trade_date: dateStr,
      ts,
      open,
      high,
      low,
      close,
      volume: Math.round(Number(series.volume?.[i] ?? 0)),
      oi: Math.round(Number(series.oi?.[i] ?? 0)),
      iv: series.iv?.[i] != null ? Number(series.iv[i]) : null,
      spot: series.spot?.[i] != null ? Number(series.spot[i]) : null,
      is_expiry_day: expiryDay,
      source: 'dhan_rollingoption',
    });
  }

  return rows;
}

async function upsertCandles(rows) {
  if (rows.length === 0) return;
  const chunkSize = 500;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    await supabaseFetch(
      'tm_options_ohlc?on_conflict=underlying,expiry_flag,expiry_code,relative_strike,option_type,timeframe,ts',
      {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(chunk),
      }
    );
  }
}

async function logSync(entry) {
  await supabaseFetch(
    'tm_sync_log?on_conflict=underlying,expiry_flag,expiry_code,relative_strike,option_type,timeframe,trade_date',
    {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([entry]),
    }
  );
}

async function main() {
  let days = getWeekdays(FROM_DATE, TO_DATE);
  if (LIMIT_DAYS && LIMIT_DAYS > 0) {
    days = days.slice(-LIMIT_DAYS);
  }

  console.log(`Dhan -> Supabase Backfill`);
  console.log(`  Range:     ${days[0] || FROM_DATE} -> ${days[days.length - 1] || TO_DATE} (${days.length} weekdays)`);
  console.log(`  Timeframe: ${TIMEFRAME} | Expiry: ${EXPIRY_FLAG} #${EXPIRY_CODE}`);
  console.log(`  Strikes:   ${STRIKES.join(', ')} | Sides: CE, PE | Dry run: ${DRY_RUN}`);

  const syncedSet = await loadAlreadySyncedSet();
  console.log(`  Already synced slices found in tm_sync_log: ${syncedSet.size}`);

  let totalInserted = 0;
  let totalSkipped = 0;
  let totalEmpty = 0;
  let totalErrors = 0;
  const totalTasks = days.length * STRIKES.length * OPTION_TYPES.length;
  let doneTasks = 0;

  for (const dateStr of days) {
    for (const strike of STRIKES) {
      for (const drvType of OPTION_TYPES) {
        doneTasks++;
        const optType = drvType === 'CALL' ? 'CE' : 'PE';
        const key = `${dateStr}|${strike}|${optType}`;

        if (syncedSet.has(key)) {
          totalSkipped++;
          continue;
        }

        try {
          const rows = await fetchDhanRolling(dateStr, strike, drvType);
          if (!DRY_RUN) {
            if (rows.length > 0) {
              await upsertCandles(rows);
              await logSync({
                underlying: UNDERLYING,
                expiry_flag: EXPIRY_FLAG,
                expiry_code: EXPIRY_CODE,
                relative_strike: strike,
                option_type: optType,
                timeframe: TIMEFRAME,
                trade_date: dateStr,
                candles_count: rows.length,
                status: 'ok',
                error_message: null,
              });
              totalInserted += rows.length;
            } else {
              await logSync({
                underlying: UNDERLYING,
                expiry_flag: EXPIRY_FLAG,
                expiry_code: EXPIRY_CODE,
                relative_strike: strike,
                option_type: optType,
                timeframe: TIMEFRAME,
                trade_date: dateStr,
                candles_count: 0,
                status: 'empty',
                error_message: null,
              });
              totalEmpty++;
            }
          } else {
            totalInserted += rows.length;
          }

          if (doneTasks % 10 === 0 || doneTasks === totalTasks || LIMIT_DAYS) {
            console.log(
              `[${doneTasks}/${totalTasks}] ${dateStr} ${strike} ${optType}: ${rows.length} candles (total rows: ${totalInserted}, empty: ${totalEmpty}, err: ${totalErrors})`
            );
          }
        } catch (err) {
          totalErrors++;
          console.error(`[ERROR] ${dateStr} ${strike} ${optType}: ${err.message}`);
          if (!DRY_RUN) {
            try {
              await logSync({
                underlying: UNDERLYING,
                expiry_flag: EXPIRY_FLAG,
                expiry_code: EXPIRY_CODE,
                relative_strike: strike,
                option_type: optType,
                timeframe: TIMEFRAME,
                trade_date: dateStr,
                candles_count: 0,
                status: 'error',
                error_message: String(err.message).slice(0, 500),
              });
            } catch {
              // ignore logging failure
            }
          }
        }

        if (DELAY_MS > 0) await sleep(DELAY_MS);
      }
    }
  }

  console.log('\n=== Backfill Summary ===');
  console.log(`Inserted/Updated candles: ${totalInserted}`);
  console.log(`Skipped (already synced): ${totalSkipped}`);
  console.log(`Empty (holidays/no data): ${totalEmpty}`);
  console.log(`Errors:                   ${totalErrors}`);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
