import type { IndicatorPoint } from './indicators';
import type { CombinedOHLCBar, OHLCBar } from './types';

/**
 * Safe, zero-eval() recursive-descent mathematical formula engine for custom indicators.
 *
 * Supported variables:
 *   open, high, low, close, volume, hl2, hlc3, ohlc4, index, ce_close, pe_close
 *
 * Supported functions (TradingView parity):
 *   Series functions (return per-bar value with warmup nulls):
 *     sma(src, period), ema(src, period), rma(src, period), stdev(src, period),
 *     highest(src, period), lowest(src, period), atr(period), rsi(period), cci(period)
 *   Math functions:
 *     abs(x), sqrt(x), log(x), max(a, b), min(a, b)
 *
 * Operators:
 *   +, -, *, /, ^, parentheses, unary -
 *
 * Edge cases handled explicitly:
 *   - Syntax errors, unknown names, bad argument counts, unbalanced parens -> clean error message
 *   - Division by zero, sqrt(<0), log(<=0), NaN, Infinity -> null (gap skipped safely in chart)
 *   - Non-positive / oversized periods -> clamped & validated
 *   - Insufficient warmup bars -> null (never emits misleading cold values)
 */

type TokenType = 'num' | 'ident' | 'op' | 'lparen' | 'rparen' | 'comma' | 'eof';

interface Token {
  type: TokenType;
  value: string;
}

const KNOWN_VARS = new Set([
  'open',
  'high',
  'low',
  'close',
  'volume',
  'hl2',
  'hlc3',
  'ohlc4',
  'index',
  'ce_close',
  'pe_close',
]);

const SERIES_FNS_2 = new Set(['sma', 'ema', 'rma', 'stdev', 'highest', 'lowest']);
const SERIES_FNS_1 = new Set(['atr', 'rsi', 'cci']);
const MATH_FNS_1 = new Set(['abs', 'sqrt', 'log']);
const MATH_FNS_2 = new Set(['max', 'min']);

const MAX_FORMULA_LEN = 300;
const MAX_PERIOD = 500;

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') { tokens.push({ type: 'lparen', value: ch }); i++; continue; }
    if (ch === ')') { tokens.push({ type: 'rparen', value: ch }); i++; continue; }
    if (ch === ',') { tokens.push({ type: 'comma', value: ch }); i++; continue; }
    if ('+-*/^'.includes(ch)) { tokens.push({ type: 'op', value: ch }); i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let start = i;
      let dotCount = 0;
      while (i < input.length && (/[0-9.]/.test(input[i]))) {
        if (input[i] === '.') dotCount++;
        if (dotCount > 1) throw new Error(`Invalid number near "${input.slice(start, i + 1)}"`);
        i++;
      }
      tokens.push({ type: 'num', value: input.slice(start, i) });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) i++;
      tokens.push({ type: 'ident', value: input.slice(start, i).toLowerCase() });
      continue;
    }
    throw new Error(`Unexpected character "${ch}"`);
  }
  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

type ASTNode =
  | { kind: 'num'; value: number }
  | { kind: 'var'; name: string }
  | { kind: 'neg'; arg: ASTNode }
  | { kind: 'bin'; op: string; left: ASTNode; right: ASTNode }
  | { kind: 'call'; name: string; args: ASTNode[] };

function parseFormula(raw: string): ASTNode {
  const trimmed = (raw || '').trim();
  if (!trimmed) throw new Error('Formula cannot be empty.');
  if (trimmed.length > MAX_FORMULA_LEN) {
    throw new Error(`Formula too long (max ${MAX_FORMULA_LEN} characters).`);
  }
  const tokens = tokenize(trimmed);
  let pos = 0;
  const peek = () => tokens[pos];
  const eat = () => tokens[pos++];

  function parseExpr(): ASTNode {
    let left = parseTerm();
    while (peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = eat().value;
      const right = parseTerm();
      left = { kind: 'bin', op, left, right };
    }
    return left;
  }

  function parseTerm(): ASTNode {
    let left = parsePower();
    while (peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = eat().value;
      const right = parsePower();
      left = { kind: 'bin', op, left, right };
    }
    return left;
  }

  function parsePower(): ASTNode {
    let base = parseUnary();
    if (peek().type === 'op' && peek().value === '^') {
      eat();
      const exp = parsePower();
      base = { kind: 'bin', op: '^', left: base, right: exp };
    }
    return base;
  }

  function parseUnary(): ASTNode {
    if (peek().type === 'op' && peek().value === '-') {
      eat();
      return { kind: 'neg', arg: parseUnary() };
    }
    if (peek().type === 'op' && peek().value === '+') {
      eat();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): ASTNode {
    const tok = peek();
    if (tok.type === 'num') {
      eat();
      const val = Number(tok.value);
      if (!Number.isFinite(val)) throw new Error(`Invalid number "${tok.value}"`);
      return { kind: 'num', value: val };
    }
    if (tok.type === 'lparen') {
      eat();
      const expr = parseExpr();
      if (peek().type !== 'rparen') throw new Error('Missing closing parenthesis ")"');
      eat();
      return expr;
    }
    if (tok.type === 'ident') {
      const name = eat().value;
      if (peek().type === 'lparen') {
        eat();
        const args: ASTNode[] = [];
        if (peek().type !== 'rparen') {
          args.push(parseExpr());
          while (peek().type === 'comma') {
            eat();
            args.push(parseExpr());
          }
        }
        if (peek().type !== 'rparen') throw new Error(`Missing ")" in call to ${name}()`);
        eat();

        if (SERIES_FNS_2.has(name) && args.length !== 2) {
          throw new Error(`${name}() expects 2 arguments: ${name}(source, period)`);
        }
        if (SERIES_FNS_1.has(name) && args.length !== 1) {
          throw new Error(`${name}() expects 1 argument: ${name}(period)`);
        }
        if (MATH_FNS_1.has(name) && args.length !== 1) {
          throw new Error(`${name}() expects 1 argument`);
        }
        if (MATH_FNS_2.has(name) && args.length !== 2) {
          throw new Error(`${name}() expects 2 arguments`);
        }
        if (
          !SERIES_FNS_2.has(name) &&
          !SERIES_FNS_1.has(name) &&
          !MATH_FNS_1.has(name) &&
          !MATH_FNS_2.has(name)
        ) {
          throw new Error(`Unknown function "${name}()"`);
        }

        // Validate literal period arguments for series functions
        if (SERIES_FNS_2.has(name) || SERIES_FNS_1.has(name)) {
          const pNode = SERIES_FNS_2.has(name) ? args[1] : args[0];
          if (pNode.kind !== 'num' || pNode.value < 1 || pNode.value > MAX_PERIOD) {
            throw new Error(`${name}() period must be a number between 1 and ${MAX_PERIOD}`);
          }
        }

        return { kind: 'call', name, args };
      }
      if (!KNOWN_VARS.has(name)) {
        throw new Error(`Unknown variable "${name}"`);
      }
      return { kind: 'var', name };
    }
    throw new Error(`Unexpected token "${tok.value || 'end of formula'}"`);
  }

  const ast = parseExpr();
  if (peek().type !== 'eof') {
    throw new Error(`Unexpected token "${peek().value}"`);
  }
  return ast;
}

export function validateFormula(formula: string): { valid: true } | { valid: false; error: string } {
  try {
    parseFormula(formula);
    return { valid: true };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid formula' };
  }
}

function getVarSeries(bars: (OHLCBar | CombinedOHLCBar)[], name: string): (number | null)[] {
  return bars.map((b, idx) => {
    switch (name) {
      case 'open': return b.open;
      case 'high': return b.high;
      case 'low': return b.low;
      case 'close': return b.close;
      case 'volume': return b.volume ?? 0;
      case 'hl2': return (b.high + b.low) / 2;
      case 'hlc3': return (b.high + b.low + b.close) / 3;
      case 'ohlc4': return (b.open + b.high + b.low + b.close) / 4;
      case 'index': return idx;
      case 'ce_close': return 'ceClose' in b ? b.ceClose : b.close;
      case 'pe_close': return 'peClose' in b ? b.peClose : null;
      default: return null;
    }
  });
}

function seriesSMA(vals: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(vals.length).fill(null);
  const p = Math.max(1, Math.floor(period));
  for (let i = p - 1; i < vals.length; i++) {
    let sum = 0;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      const v = vals[j];
      if (v === null || !Number.isFinite(v)) { ok = false; break; }
      sum += v;
    }
    if (ok) out[i] = sum / p;
  }
  return out;
}

function seriesEMA(vals: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(vals.length).fill(null);
  const p = Math.max(1, Math.floor(period));
  const k = 2 / (p + 1);
  let seeded = false;
  let prev = 0;
  let seedBuf: number[] = [];
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (v === null || !Number.isFinite(v)) continue;
    if (!seeded) {
      seedBuf.push(v);
      if (seedBuf.length === p) {
        prev = seedBuf.reduce((a, b) => a + b, 0) / p;
        out[i] = prev;
        seeded = true;
      }
    } else {
      prev = v * k + prev * (1 - k);
      out[i] = prev;
    }
  }
  return out;
}

function seriesRMA(vals: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(vals.length).fill(null);
  const p = Math.max(1, Math.floor(period));
  const alpha = 1 / p;
  let seeded = false;
  let prev = 0;
  let seedBuf: number[] = [];
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (v === null || !Number.isFinite(v)) continue;
    if (!seeded) {
      seedBuf.push(v);
      if (seedBuf.length === p) {
        prev = seedBuf.reduce((a, b) => a + b, 0) / p;
        out[i] = prev;
        seeded = true;
      }
    } else {
      prev = alpha * v + (1 - alpha) * prev;
      out[i] = prev;
    }
  }
  return out;
}

function seriesStdev(vals: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(vals.length).fill(null);
  const p = Math.max(1, Math.floor(period));
  const sma = seriesSMA(vals, p);
  for (let i = p - 1; i < vals.length; i++) {
    const m = sma[i];
    if (m === null) continue;
    let sumSq = 0;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      const v = vals[j];
      if (v === null || !Number.isFinite(v)) { ok = false; break; }
      sumSq += (v - m) ** 2;
    }
    if (ok) out[i] = Math.sqrt(sumSq / p);
  }
  return out;
}

function seriesExtreme(vals: (number | null)[], period: number, mode: 'max' | 'min'): (number | null)[] {
  const out: (number | null)[] = new Array(vals.length).fill(null);
  const p = Math.max(1, Math.floor(period));
  for (let i = p - 1; i < vals.length; i++) {
    let acc = mode === 'max' ? -Infinity : Infinity;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      const v = vals[j];
      if (v === null || !Number.isFinite(v)) { ok = false; break; }
      acc = mode === 'max' ? Math.max(acc, v) : Math.min(acc, v);
    }
    if (ok && Number.isFinite(acc)) out[i] = acc;
  }
  return out;
}

function seriesATR(bars: OHLCBar[], period: number): (number | null)[] {
  const tr: (number | null)[] = bars.map((b, i) =>
    i === 0
      ? b.high - b.low
      : Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close))
  );
  return seriesRMA(tr, period);
}

function seriesRSI(bars: OHLCBar[], period: number): (number | null)[] {
  const gains: (number | null)[] = [null];
  const losses: (number | null)[] = [null];
  for (let i = 1; i < bars.length; i++) {
    const d = bars[i].close - bars[i - 1].close;
    gains.push(d > 0 ? d : 0);
    losses.push(d < 0 ? -d : 0);
  }
  const ag = seriesRMA(gains, period);
  const al = seriesRMA(losses, period);
  return bars.map((_, i) => {
    const u = ag[i];
    const d = al[i];
    if (u === null || d === null) return null;
    if (u === 0 && d === 0) return 50;
    if (d === 0) return 100;
    if (u === 0) return 0;
    return 100 - 100 / (1 + u / d);
  });
}

function seriesCCI(bars: OHLCBar[], period: number): (number | null)[] {
  const p = Math.max(1, Math.floor(period));
  const tp = bars.map((b) => (b.high + b.low + b.close) / 3);
  const sma = seriesSMA(tp, p);
  const out: (number | null)[] = new Array(bars.length).fill(null);
  for (let i = p - 1; i < bars.length; i++) {
    const m = sma[i];
    if (m === null) continue;
    let dev = 0;
    for (let j = i - p + 1; j <= i; j++) dev += Math.abs(tp[j] - m);
    const md = dev / p;
    out[i] = md === 0 ? 0 : (tp[i] - m) / (0.015 * md);
  }
  return out;
}

function evalNode(node: ASTNode, bars: (OHLCBar | CombinedOHLCBar)[]): (number | null)[] {
  const n = bars.length;
  switch (node.kind) {
    case 'num':
      return new Array(n).fill(node.value);
    case 'var':
      return getVarSeries(bars, node.name);
    case 'neg': {
      const a = evalNode(node.arg, bars);
      return a.map((v) => (v === null ? null : -v));
    }
    case 'bin': {
      const l = evalNode(node.left, bars);
      const r = evalNode(node.right, bars);
      return l.map((lv, i) => {
        const rv = r[i];
        if (lv === null || rv === null) return null;
        let res: number;
        switch (node.op) {
          case '+': res = lv + rv; break;
          case '-': res = lv - rv; break;
          case '*': res = lv * rv; break;
          case '/': res = rv === 0 ? NaN : lv / rv; break;
          case '^': res = Math.pow(lv, rv); break;
          default: return null;
        }
        return Number.isFinite(res) ? res : null;
      });
    }
    case 'call': {
      const name = node.name;
      if (SERIES_FNS_2.has(name)) {
        const src = evalNode(node.args[0], bars);
        const p = (node.args[1] as { kind: 'num'; value: number }).value;
        switch (name) {
          case 'sma': return seriesSMA(src, p);
          case 'ema': return seriesEMA(src, p);
          case 'rma': return seriesRMA(src, p);
          case 'stdev': return seriesStdev(src, p);
          case 'highest': return seriesExtreme(src, p, 'max');
          case 'lowest': return seriesExtreme(src, p, 'min');
        }
      }
      if (SERIES_FNS_1.has(name)) {
        const p = (node.args[0] as { kind: 'num'; value: number }).value;
        switch (name) {
          case 'atr': return seriesATR(bars, p);
          case 'rsi': return seriesRSI(bars, p);
          case 'cci': return seriesCCI(bars, p);
        }
      }
      if (MATH_FNS_1.has(name)) {
        const a = evalNode(node.args[0], bars);
        return a.map((v) => {
          if (v === null) return null;
          const res =
            name === 'abs' ? Math.abs(v) : name === 'sqrt' ? (v < 0 ? NaN : Math.sqrt(v)) : v <= 0 ? NaN : Math.log(v);
          return Number.isFinite(res) ? res : null;
        });
      }
      if (MATH_FNS_2.has(name)) {
        const a = evalNode(node.args[0], bars);
        const b = evalNode(node.args[1], bars);
        return a.map((av, i) => {
          const bv = b[i];
          if (av === null || bv === null) return null;
          const res = name === 'max' ? Math.max(av, bv) : Math.min(av, bv);
          return Number.isFinite(res) ? res : null;
        });
      }
      return new Array(n).fill(null);
    }
  }
}

export function calculateCustomFormula(
  bars: (OHLCBar | CombinedOHLCBar)[],
  formula: string
): { points: IndicatorPoint[]; error?: string } {
  if (bars.length === 0) return { points: [] };
  try {
    const ast = parseFormula(formula);
    const series = evalNode(ast, bars);
    const points: IndicatorPoint[] = [];
    for (let i = 0; i < bars.length; i++) {
      const v = series[i];
      if (v !== null && Number.isFinite(v)) {
        points.push({ time: bars[i].timestamp, value: Math.round(v * 10000) / 10000 });
      }
    }
    return { points };
  } catch (err) {
    return {
      points: [],
      error: err instanceof Error ? err.message : 'Invalid custom formula',
    };
  }
}
