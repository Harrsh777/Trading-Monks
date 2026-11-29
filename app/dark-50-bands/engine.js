/*
 * Dark 50 Band: signal engine + canvas renderers for /dark-50-bands.
 *
 * Ported from the standalone dark.html. Everything is scoped to `root`, and the
 * returned function tears the page down (animation loop, observers, listeners),
 * so client-side navigation and React's dev double-mount stay leak-free.
 *
 * All charts use simulated price data generated in the browser.
 */

/**
 * @param {HTMLElement} root  the `.d50` wrapper element
 * @param {string} mono       CSS font-family for canvas labels
 * @returns {() => void}      cleanup
 */
export function startDark50Band(root, mono) {
  const MONO = mono || "monospace";
  const controller = new AbortController();
  const { signal } = controller;
  let alive = true;
  let rafId = 0;

  /* ============================================================
     DARK 50 BAND — SIGNAL ENGINE
     All rules live here. Edit CFG / runBand() to match the
     production algorithm. Everything is causal: a value at bar i
     only uses bars 0..i, so streaming the chart is honest.
     ============================================================ */
  const CFG = {
    bandLen: 50,        // the "50" in Dark 50 Band (EMA of close)
    atrLen: 20,         // volatility for band width
    bandWidth: 1.1,     // band half-width in ATRs
    guideLen: 20,       // fast guide (dotted line)
    slopeLook: 5,       // bars used to measure band slope
    slopeMin: 0.0012,   // minimum slope (fraction of price) to call a trend
    setupExpiry: 6,     // bars allowed between setup and confirmation
    slBuffer: 0.15,     // stop buffer beyond setup extreme, in ATRs
    awayLook: 15,       // price must have been fully outside the band within this many bars
    rr: 2               // target = entry + rr × risk
  };

  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

  /* Synthetic NIFTY-style daily candles. mode: up | down | range | mixed */
  function genSeries(n, seed, mode, start) {
    const r = rng(seed);
    let p = start || 22000, anchor = p;
    let dir = mode === 'up' ? 1 : mode === 'down' ? -1 : mode === 'range' ? 0 : (r() < 0.5 ? 1 : -1);
    let macroLeft = 140 + r() * 120, inTrend = true, phaseLeft = 25 + r() * 30;
    const out = [];
    for (let i = 0; i < n; i++) {
      if (mode === 'mixed' && --macroLeft <= 0) { dir = dir === 1 ? -1 : 1; if (r() < 0.25) dir = 0; macroLeft = 120 + r() * 140; anchor = p; }
      if (--phaseLeft <= 0) { inTrend = !inTrend; phaseLeft = inTrend ? 18 + r() * 38 : 7 + r() * 13; }
      let drift;
      if (dir !== 0) drift = inTrend ? dir * 0.0023 : -dir * 0.0036;
      else drift = (anchor - p) / p * 0.04 + 0.0005 * Math.sin(i / 7);
      const vol = 0.0075 * (1 + 0.35 * Math.sin(i / 23));
      const o = p * (1 + 0.0022 * gauss(r));
      const c = o * (1 + drift + vol * gauss(r));
      const h = Math.max(o, c) * (1 + Math.abs(gauss(r)) * 0.0035);
      const l = Math.min(o, c) * (1 - Math.abs(gauss(r)) * 0.0035);
      out.push({ o, h, l, c });
      p = c;
    }
    return out;
  }

  function ema(arr, n) { const k = 2 / (n + 1); const out = []; let e = arr[0]; for (let i = 0; i < arr.length; i++) { e = i === 0 ? arr[0] : arr[i] * k + e * (1 - k); out.push(e); } return out; }

  function runBand(C) {
    const n = C.length, close = C.map(x => x.c);
    const mid = ema(close, CFG.bandLen), guide = ema(close, CFG.guideLen);
    const tr = C.map((x, i) => i === 0 ? x.h - x.l : Math.max(x.h - x.l, Math.abs(x.h - C[i - 1].c), Math.abs(x.l - C[i - 1].c)));
    const atr = ema(tr, CFG.atrLen);
    const up = mid.map((m, i) => m + CFG.bandWidth * atr[i]);
    const lo = mid.map((m, i) => m - CFG.bandWidth * atr[i]);
    const trend = new Array(n).fill(0);
    const state = new Array(n).fill('scan');      // scan | setup | trade
    const alerts = new Array(n).fill(0);          // +1 buy-setup candle, -1 sell-setup candle
    const trigger = new Array(n).fill(null);      // active trigger level per bar
    const signals = [], events = [];
    let setup = null, trade = null;
    const warm = CFG.bandLen + 5;
    for (let i = 0; i < n; i++) {
      if (i >= CFG.slopeLook) {
        const s = (mid[i] - mid[i - CFG.slopeLook]) / mid[i];
        trend[i] = (s > CFG.slopeMin && guide[i] > mid[i]) ? 1 : (s < -CFG.slopeMin && guide[i] < mid[i]) ? -1 : 0;
      }
      if (i < warm) continue;
      const b = C[i];
      // 1) manage open trade
      if (trade) {
        const t = trade;
        const hitSL = t.dir === 1 ? b.l <= t.sl : b.h >= t.sl;
        const hitTG = t.dir === 1 ? b.h >= t.tgt : b.l <= t.tgt;
        if (hitSL || hitTG) {
          t.exitI = i; t.R = hitSL ? -1 : CFG.rr; t.exitPx = hitSL ? t.sl : t.tgt;
          events.push({ i, type: hitSL ? 'stop' : 'target', s: t });
          trade = null;
        } else { state[i] = 'trade'; continue; }
      }
      // 2) progress an armed setup
      if (setup) {
        const d = setup.dir;
        const broke = d === 1 ? b.c < lo[i] : b.c > up[i];
        const confirmed = d === 1 ? b.c > setup.trig : b.c < setup.trig;
        if (broke || trend[i] !== d) { events.push({ i, type: 'cancel', why: broke ? 'closed through band' : 'trend faded' }); setup = null; }
        else if (confirmed) {
          const entry = b.c;
          const sl = d === 1 ? Math.min(setup.ext, b.l) - CFG.slBuffer * atr[i] : Math.max(setup.ext, b.h) + CFG.slBuffer * atr[i];
          const risk = Math.abs(entry - sl);
          const s = { i, dir: d, entry, sl, tgt: entry + d * CFG.rr * risk, risk, setupI: setup.start, trig: setup.trig, exitI: null, R: null };
          signals.push(s); events.push({ i, type: 'signal', s });
          trade = s; setup = null; state[i] = 'trade'; trigger[i] = s.trig;
          continue;
        } else if (i - setup.last > CFG.setupExpiry) { events.push({ i, type: 'cancel', why: 'no confirmation' }); setup = null; }
        else {
          const touch = d === 1 ? b.l <= up[i] : b.h >= lo[i];
          if (touch) { alerts[i] = d; setup.last = i; setup.trig = d === 1 ? b.h : b.l; setup.ext = d === 1 ? Math.min(setup.ext, b.l) : Math.max(setup.ext, b.h); }
          state[i] = 'setup'; trigger[i] = setup.trig; continue;
        }
      }
      // 3) look for a new setup: trend + pullback into band without closing through it
      if (!setup && trend[i] !== 0) {
        const d = trend[i];
        const touch = d === 1 ? (b.l <= up[i] && b.c >= lo[i]) : (b.h >= lo[i] && b.c <= up[i]);
        let away = false;
        for (let k = Math.max(0, i - CFG.awayLook); k < i; k++) if (d === 1 ? C[k].l > up[k] : C[k].h < lo[k]) { away = true; break; }
        if (touch && away) {
          setup = { dir: d, start: i, last: i, trig: d === 1 ? b.h : b.l, ext: d === 1 ? b.l : b.h };
          alerts[i] = d; state[i] = 'setup'; trigger[i] = setup.trig;
          events.push({ i, type: 'setup', dir: d, trig: setup.trig });
        }
      }
    }
    return { mid, up, lo, guide, atr, trend, state, alerts, trigger, signals, events };
  }



  /* ============================================================
     SHARED CHART RENDERER
     ============================================================ */
  const COL = { gold:'#d6b574', goldHi:'#f1dca8', goldLo:'#7a6232', ivory:'#f5f1e8', buy:'#35d07f', sell:'#f06464' };
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  const fmt = (v, d = 2) => v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  function fit(cv) {
    const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0);
    return { ctx, w: r.width, h: r.height };
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function tag(ctx, x, y, text, fg, bg, align) {
    ctx.font = `500 10px ${MONO}`;
    const w = ctx.measureText(text).width + 12, h = 18;
    const bx = align === 'right' ? x - w : x;
    rr(ctx, bx, y - h / 2, w, h, 4); ctx.fillStyle = bg; ctx.fill();
    ctx.fillStyle = fg; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(text, bx + 6, y + .5);
    return w;
  }

  /* o: {C,A,rect,left,step,cursor,yMin,yMax,layers,t,pulse,focus,axis,activeLabels,dimBefore} */
  function drawChart(ctx, o) {
    const { C, A, rect, left, step, yMin, yMax, layers: L } = o;
    const f = Math.min(Math.floor(o.cursor), C.length - 1), frac = o.cursor - Math.floor(o.cursor);
    const lastC = f - 1; // last completed bar
    const X = i => rect.x + (i - left) * step + step / 2;
    const Y = p => rect.y + (yMax - p) / (yMax - yMin) * rect.h;
    const i0 = Math.max(1, Math.floor(left) - 1);
    const t = o.t || 0;
    ctx.save();
    ctx.beginPath(); ctx.rect(rect.x - 2, rect.y - 40, rect.w + 200, rect.h + 80); ctx.clip();

    // grid
    if (o.axis) {
      const span = yMax - yMin, raw = span / 5, mag = Math.pow(10, Math.floor(Math.log10(raw)));
      const stepP = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw;
      ctx.strokeStyle = 'rgba(245,241,232,0.045)'; ctx.lineWidth = 1;
      for (let p = Math.ceil(yMin / stepP) * stepP; p <= yMax; p += stepP) {
        const y = Math.round(Y(p)) + .5; ctx.beginPath(); ctx.moveTo(rect.x, y); ctx.lineTo(rect.x + rect.w, y); ctx.stroke();
      }
    }

    // helper: point series value at index with partial last bar
    const pts = (arr) => {
      const out = [];
      for (let i = i0; i <= lastC; i++) out.push([X(i), Y(arr[i]), i]);
      if (frac > 0 && f > 0 && f < C.length) { const a = arr[f - 1], b = arr[f]; out.push([X(f - 1) + step * frac, Y(a + (b - a) * frac), f]); }
      return out;
    };

    // BAND
    if (L.band && lastC > i0) {
      const U = pts(A.up), D = pts(A.lo);
      // base fill
      ctx.beginPath(); U.forEach((p, k) => k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      for (let k = D.length - 1; k >= 0; k--) ctx.lineTo(D[k][0], D[k][1]);
      ctx.closePath(); ctx.fillStyle = 'rgba(214,181,116,0.045)'; ctx.fill();
      // trending runs: brighter fill + glowing edges
      let k = 0;
      while (k < U.length) {
        const tr = A.trend[U[k][2]];
        if (!tr) { k++; continue; }
        let j = k; while (j + 1 < U.length && A.trend[U[j + 1][2]] === tr) j++;
        const a = Math.max(0, k - 1);
        ctx.beginPath(); for (let q = a; q <= j; q++) q === a ? ctx.moveTo(U[q][0], U[q][1]) : ctx.lineTo(U[q][0], U[q][1]);
        for (let q = j; q >= a; q--) ctx.lineTo(D[q][0], D[q][1]);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
        g.addColorStop(0, 'rgba(214,181,116,0.13)'); g.addColorStop(1, 'rgba(214,181,116,0.06)');
        ctx.fillStyle = g; ctx.fill();
        k = j + 1;
      }
      const edge = (P, main) => {
        // dim full line
        ctx.beginPath(); P.forEach((p, q) => q ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
        ctx.strokeStyle = 'rgba(245,241,232,0.16)'; ctx.lineWidth = 1; ctx.stroke();
        // bright where trending
        ctx.save(); ctx.shadowColor = 'rgba(214,181,116,0.7)'; ctx.shadowBlur = 10;
        ctx.strokeStyle = main ? COL.goldHi : COL.gold; ctx.lineWidth = main ? 1.6 : 1.1; ctx.lineJoin = 'round';
        ctx.beginPath(); let on = false;
        for (let q = 1; q < P.length; q++) {
          if (A.trend[P[q][2]]) { if (!on) { ctx.moveTo(P[q - 1][0], P[q - 1][1]); on = true; } ctx.lineTo(P[q][0], P[q][1]); } else on = false;
        }
        ctx.stroke(); ctx.restore();
      };
      // the edge price pulls back to gets the brighter line
      const lastTrend = A.trend[Math.max(0, lastC)];
      edge(U, lastTrend !== -1); edge(D, lastTrend === -1);
    }

    // GUIDE (dotted 20)
    if (L.guide) {
      const G = pts(A.guide);
      ctx.save(); ctx.setLineDash([1.5, 5]); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(245,241,232,0.38)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); G.forEach((p, q) => q ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); ctx.restore();
    }

    // TRADE LEVELS
    const visSig = A.signals.filter(s => s.i <= lastC && (s.exitI == null || s.exitI >= left - 2) && s.i <= left + rect.w / step + 2);
    if (L.levels) {
      for (const s of visSig) {
        const closed = s.exitI != null && s.exitI <= lastC;
        const focus = o.focus ? o.focus === s : !closed;
        const xa = X(s.i), xb = closed ? X(s.exitI) : X(f - 1) + step * frac + step * 0.5;
        const ye = Y(s.entry), yt = Y(s.tgt), ys = Y(s.sl);
        const alpha = focus ? 1 : 0.45;
        ctx.fillStyle = rgba(COL.buy, 0.085 * alpha); ctx.fillRect(xa, Math.min(ye, yt), xb - xa, Math.abs(yt - ye));
        ctx.fillStyle = rgba(COL.sell, 0.085 * alpha); ctx.fillRect(xa, Math.min(ye, ys), xb - xa, Math.abs(ys - ye));
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(COL.buy, .8 * alpha); ctx.beginPath(); ctx.moveTo(xa, Math.round(yt) + .5); ctx.lineTo(xb, Math.round(yt) + .5); ctx.stroke();
        ctx.strokeStyle = rgba(COL.sell, .8 * alpha); ctx.beginPath(); ctx.moveTo(xa, Math.round(ys) + .5); ctx.lineTo(xb, Math.round(ys) + .5); ctx.stroke();
        ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = rgba(COL.ivory, .55 * alpha); ctx.beginPath(); ctx.moveTo(xa, Math.round(ye) + .5); ctx.lineTo(xb, Math.round(ye) + .5); ctx.stroke(); ctx.restore();
        if (focus && o.activeLabels !== false) {
          tag(ctx, xb + 6, yt, 'TGT ' + fmt(s.tgt, 1), '#0b1a12', COL.buy);
          tag(ctx, xb + 6, ys, 'SL ' + fmt(s.sl, 1), '#1f0c0c', COL.sell);
          tag(ctx, xb + 6, ye, 'ENTRY ' + fmt(s.entry, 1), '#121418', 'rgba(245,241,232,0.85)');
        }
        if (closed) {
          const win = s.R > 0, y = Y(s.exitPx);
          ctx.save(); ctx.shadowColor = win ? COL.buy : COL.sell; ctx.shadowBlur = 12;
          ctx.beginPath(); ctx.arc(xb, y, 3.5, 0, Math.PI * 2); ctx.fillStyle = win ? COL.buy : COL.sell; ctx.fill(); ctx.restore();
          tag(ctx, xb + 7, y + (s.dir === 1 ? (win ? -12 : 12) : (win ? 12 : -12)), (win ? '+' : '−') + Math.abs(s.R) + 'R', win ? COL.buy : COL.sell, 'rgba(8,9,11,0.85)');
        }
      }
    }

    // TRIGGER LINES (setup in progress)
    if (L.setups) {
      ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = rgba(COL.goldHi, .8); ctx.lineWidth = 1;
      for (let i = i0; i <= lastC; i++) {
        if (A.trigger[i] == null || A.state[i] !== 'setup') continue;
        const y = Math.round(Y(A.trigger[i])) + .5;
        const nextSetup = i + 1 <= lastC && (A.state[i + 1] === 'setup' || (A.signals.some(s => s.i === i + 1)));
        ctx.beginPath(); ctx.moveTo(X(i) - step * .45, y); ctx.lineTo(X(i) + step * (nextSetup ? 1 : .45), y); ctx.stroke();
      }
      ctx.restore();
      if (lastC >= 0 && A.state[lastC] === 'setup' && A.trigger[lastC] != null) {
        const y = Y(A.trigger[lastC]);
        ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = rgba(COL.goldHi, .5); ctx.beginPath(); ctx.moveTo(X(lastC), y); ctx.lineTo(X(f) + step * 1.5, y); ctx.stroke(); ctx.restore();
        if (o.activeLabels !== false) tag(ctx, X(f) + step * 1.5 + 4, y, 'TRIGGER ' + fmt(A.trigger[lastC], 1), '#1a1407', COL.goldHi);
      }
    }

    // CANDLES
    const bw = Math.max(1, Math.min(step * 0.62, 11));
    for (let i = i0; i <= Math.min(f, C.length - 1); i++) {
      let { o: op, h, l, c } = C[i];
      let partial = false;
      if (i === f) { if (frac <= 0) continue; partial = true; const e = easeOut(frac); const c2 = op + (c - op) * e; h = Math.max(op, c2) + (h - Math.max(op, c)) * frac; l = Math.min(op, c2) - (Math.min(op, c) - l) * frac; c = c2; }
      const x = X(i), bull = c >= op;
      const isAlert = L.setups && !partial && A.alerts[i] !== 0;
      const dim = o.dimBefore != null && i < o.dimBefore ? 0.45 : 1;
      let stroke, fill;
      if (isAlert) { stroke = COL.goldHi; fill = bull ? COL.gold : 'rgba(214,181,116,0.25)'; }
      else if (bull) { stroke = rgba(COL.ivory, .82 * dim); fill = rgba(COL.ivory, .78 * dim); }
      else { stroke = rgba(COL.ivory, .42 * dim); fill = 'rgba(8,9,11,1)'; }
      if (isAlert) { ctx.save(); ctx.shadowColor = 'rgba(214,181,116,0.8)'; ctx.shadowBlur = 12 + 4 * Math.sin(t / 260 + i); }
      ctx.strokeStyle = stroke; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(x) + .5, Y(h)); ctx.lineTo(Math.round(x) + .5, Y(l)); ctx.stroke();
      const yt = Y(Math.max(op, c)), yb = Y(Math.min(op, c)), hh = Math.max(1, yb - yt);
      ctx.fillStyle = fill; ctx.fillRect(Math.round(x - bw / 2) + .5, yt, Math.round(bw) - 1, hh);
      ctx.strokeRect(Math.round(x - bw / 2) + .5, yt, Math.round(bw) - 1, hh);
      if (isAlert) ctx.restore();
    }

    // live scanline on forming candle
    if (o.scan && frac > 0) {
      const x = X(f), g = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
      g.addColorStop(0, 'rgba(214,181,116,0)'); g.addColorStop(.5, 'rgba(214,181,116,0.16)'); g.addColorStop(1, 'rgba(214,181,116,0)');
      ctx.fillStyle = g; ctx.fillRect(x - step / 2, rect.y, step, rect.h);
    }

    // SIGNAL MARKERS
    for (const s of visSig) {
      const b = C[s.i], x = X(s.i), up = s.dir === 1;
      const y = up ? Y(b.l) + 16 : Y(b.h) - 16, col = up ? COL.buy : COL.sell;
      const since = o.pulse && o.pulse.has(s.i) ? Math.max(0, t - o.pulse.get(s.i)) : 1e9;
      const pop = since < 500 ? easeOut(since / 500) : 1;
      const sz = 6.5 * (0.4 + 0.6 * pop) * (since < 500 ? 1 + 0.4 * Math.sin(pop * Math.PI) : 1);
      if (since < 2200) { const p = since / 2200; ctx.beginPath(); ctx.arc(x, y, 6 + p * 34, 0, Math.PI * 2); ctx.strokeStyle = rgba(col, .6 * (1 - p)); ctx.lineWidth = 1.5; ctx.stroke(); }
      if (o.focus === s) { ctx.beginPath(); ctx.arc(x, y, 14, 0, Math.PI * 2); ctx.strokeStyle = rgba(col, .5); ctx.lineWidth = 1; ctx.stroke(); }
      ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 16;
      ctx.beginPath();
      if (up) { ctx.moveTo(x, y - sz); ctx.lineTo(x + sz, y + sz * .8); ctx.lineTo(x - sz, y + sz * .8); }
      else { ctx.moveTo(x, y + sz); ctx.lineTo(x + sz, y - sz * .8); ctx.lineTo(x - sz, y - sz * .8); }
      ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.restore();
      ctx.font = `500 9.5px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = rgba(col, pop);
      ctx.fillText(up ? 'BUY' : 'SELL', x, up ? y + 18 : y - 18);
      s._mx = x; s._my = y;
    }
    ctx.restore();

    // AXIS
    if (o.axis) {
      const span = yMax - yMin, raw = span / 5, mag = Math.pow(10, Math.floor(Math.log10(raw)));
      const stepP = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw;
      ctx.font = `10px ${MONO}`; ctx.fillStyle = 'rgba(245,241,232,0.32)'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      for (let p = Math.ceil(yMin / stepP) * stepP; p <= yMax; p += stepP) { const y = Y(p); if (y > rect.y + 6 && y < rect.y + rect.h - 6) ctx.fillText(fmt(p, 0), rect.x + rect.w + 10, y); }
      if (f > 0) {
        const cur = frac > 0 ? C[f].o + (C[f].c - C[f].o) * easeOut(frac) : C[lastC].c;
        const y = clamp(Y(cur), rect.y, rect.y + rect.h);
        ctx.save(); ctx.setLineDash([2, 3]); ctx.strokeStyle = 'rgba(214,181,116,0.35)'; ctx.beginPath(); ctx.moveTo(rect.x, Math.round(y) + .5); ctx.lineTo(rect.x + rect.w + 6, Math.round(y) + .5); ctx.stroke(); ctx.restore();
        tag(ctx, rect.x + rect.w + 4, y, fmt(cur, 1), '#1a1407', COL.goldHi);
      }
    }
    return { X, Y, lastC, f, frac };
  }

  /* ============================================================
     HERO — live streaming chart
     ============================================================ */
  const H = { mode: 'up', speed: 2, playing: true, layers: { band: true, guide: true, levels: true, setups: true }, pulse: new Map(), pin: null, mouse: null, rect: null, step: 10, yMin: 0, yMax: 1, visible: true, last: 0 };
  const BASE_BPS = 3.2; // bars per second at 1×
  const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
  const heroCv = $('#heroCanvas');

  /* Hero showcase: pick the seed with the longest streak of winning trades and
     replay only that streak. Playback restarts on fresh data before the next
     losing setup, and earlier losers are dropped from the hero's history. */
  function heroPick(seed0) {
    let best = null;
    for (let k = 0, seed = seed0; k < 80; k++, seed += 97) {
      const C = genSeries(1500, seed, H.mode, 21500 + (seed % 7) * 230);
      const A = runBand(C);
      const sigs = A.signals;
      const fi = sigs.findIndex(s => s.setupI > 170 && s.R > 0 && (H.mode !== 'up' || s.dir === 1));
      if (fi < 0) continue;
      let j = fi; while (j < sigs.length && sigs[j].R > 0) j++;
      const wins = j - fi, stop = sigs[j];
      if (!best || wins > best.wins) best = { seed, C, A, first: sigs[fi], wins, endAt: stop ? stop.setupI : C.length - 3 };
      if (wins >= 6) break;
    }
    return best;
  }
  function heroClean(A, first) {
    const drop = new Set(A.signals.filter(s => !(s.R > 0) && s.i < first.i));
    if (!drop.size) return;
    A.signals = A.signals.filter(s => !drop.has(s));
    A.events = A.events.filter(e => !(e.s && drop.has(e.s)));
    for (const s of drop) for (let i = s.i; i <= (s.exitI ?? s.i); i++) if (A.state[i] === 'trade') A.state[i] = 'scan';
  }
  function heroReset(newSeed) {
    const pick = heroPick(newSeed != null ? newSeed : (H.seed || 41) + 97);
    H.seed = pick.seed; H.C = pick.C; H.A = pick.A; H.endAt = pick.endAt;
    const first = pick.first;
    heroClean(H.A, first);
    H.cursor = first.setupI - 10;
    H.barTime = new Map();
    H.evPtr = 0; H.log = []; H.latest = null; H.confirmAt = -1; H.pin = null; H.pulse.clear();
    while (H.evPtr < H.A.events.length && H.A.events[H.evPtr].i < Math.floor(H.cursor) - 1) consumeEvent(H.A.events[H.evPtr++], true);
    H.yMin = 0; H.yMax = 0; H.fade = 0;
    $('#unpin').hidden = true;
    renderLog(); H.panelKey = '';
  }
  /* Real wall-clock (IST) stamp for hero bar i. A bar is stamped the first time
     it is asked for: streaming bars get "now", history is back-dated by the
     playback rate. Cached so a stamp never changes once shown. */
  const IST_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  const IST_DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
  function barMs(i) {
    let t = H.barTime.get(i);
    if (t == null) {
      const closeAt = i + 1; // bar i closes when the cursor reaches i + 1
      t = Date.now() - Math.max(0, H.cursor - closeAt) * 1000 / (BASE_BPS * H.speed);
      H.barTime.set(i, t);
    }
    return t;
  }
  const timeOf = i => IST_TIME.format(barMs(i));
  const stampOf = i => IST_DATE.format(barMs(i)) + ' · ' + IST_TIME.format(barMs(i));
  const clockEl = $('#liveClock');
  let clockKey = '';
  function tickClock() {
    if (!clockEl) return;
    const s = IST_DATE.format(Date.now()) + ' · ' + IST_TIME.format(Date.now()) + ' IST';
    if (s !== clockKey) { clockKey = s; clockEl.textContent = H.playing ? 'Live · ' + s : 'Paused · ' + s; }
  }

  function consumeEvent(e, silent) {
    const d = timeOf(e.i);
    let text, kind;
    if (e.type === 'setup') { kind = 'setup'; text = (e.dir === 1 ? 'Pullback into rising Band. Setup armed' : 'Rally into falling Band. Setup armed'); }
    else if (e.type === 'signal') { kind = e.s.dir === 1 ? 'buy' : 'sell'; text = (e.s.dir === 1 ? 'BUY' : 'SELL') + ' confirmed @ ' + fmt(e.s.entry, 1); H.latest = e.s; if (!silent) { H.pulse.set(e.s.i, performance.now()); H.confirmAt = e.i; } }
    else if (e.type === 'target') { kind = 'target'; text = 'Target hit: +' + CFG.rr + 'R'; }
    else if (e.type === 'stop') { kind = 'stop'; text = 'Stop hit: −1R, loss capped'; }
    else { kind = 'cancel'; text = 'Setup cancelled (' + e.why + ')'; }
    H.log.unshift({ d, text, kind }); if (H.log.length > 6) H.log.pop();
    if (!silent) { const ol = $('#log'); ol.insertAdjacentHTML('afterbegin', logItem(H.log[0])); while (ol.children.length > 6) ol.lastElementChild.remove(); }
  }
  const logItem = l => `<li class="k-${l.kind}"><time>${l.d}</time><i></i><span>${l.text}</span></li>`;
  function renderLog() { $('#log').innerHTML = H.log.map(logItem).join(''); $$('#log li').forEach(li => li.style.animation = 'none'); }

  function heroLayout() {
    const desk = window.matchMedia('(min-width: 981px)').matches;
    const cr = heroCv.getBoundingClientRect();
    if (desk) {
      const copy = $('.hero-copy').getBoundingClientRect(), panel = $('#panel').getBoundingClientRect(), ctr = $('#controls').getBoundingClientRect();
      const y = copy.bottom - cr.top + 40;
      H.rect = { x: 24, y, w: Math.max(200, panel.left - cr.left - 24 - 150), h: Math.max(160, ctr.top - cr.top - 56 - y) };
    } else {
      H.rect = { x: 8, y: 28, w: cr.width - 8 - 74, h: cr.height - 56 };
    }
    H.step = clamp(H.rect.w / 92, 5.5, 13);
  }

  function heroFrame(now) {
    const dt = Math.min(0.05, (now - (H.last || now)) / 1000); H.last = now;
    if (H.playing && H.visible) {
      H.cursor += dt * BASE_BPS * H.speed;
      if (H.cursor >= H.endAt || H.cursor >= H.C.length - 3) heroReset();
    }
    tickClock();
    // consume events whose bar has closed
    while (H.evPtr < H.A.events.length && H.A.events[H.evPtr].i <= Math.floor(H.cursor) - 1) consumeEvent(H.A.events[H.evPtr++], false);
    if (!H.visible) return;
    const { ctx, w, h } = fit(heroCv);
    ctx.clearRect(0, 0, w, h);
    const R = H.rect, step = H.step, padBars = Math.ceil(125 / step);
    const left = H.cursor + padBars - R.w / step;
    // target y-range
    const a = Math.max(0, Math.floor(left)), b = Math.min(H.C.length - 1, Math.floor(H.cursor));
    let mn = Infinity, mx = -Infinity;
    for (let i = a; i <= b; i++) { mn = Math.min(mn, H.C[i].l, H.layers.band ? H.A.lo[i] : Infinity); mx = Math.max(mx, H.C[i].h, H.layers.band ? H.A.up[i] : -Infinity); }
    const act = H.A.signals.find(s => s.i <= b - 1 && (s.exitI == null || s.exitI > b - 1));
    if (act && H.layers.levels) { mn = Math.min(mn, act.sl, act.tgt); mx = Math.max(mx, act.sl, act.tgt); }
    const pad = (mx - mn) * 0.08; mn -= pad; mx += pad;
    if (!H.yMax) { H.yMin = mn; H.yMax = mx; }
    const k = Math.min(1, dt * 3.5); H.yMin += (mn - H.yMin) * k; H.yMax += (mx - H.yMax) * k;

    const r = drawChart(ctx, { C: H.C, A: H.A, rect: R, left, step, cursor: H.cursor, yMin: H.yMin, yMax: H.yMax, layers: H.layers, t: now, pulse: H.pulse, focus: H.pin, axis: true, scan: true });
    H.X = r.X; H.Y = r.Y; H.lastC = r.lastC; H.left = left;

    // left fade so candles dissolve under the copy
    const g = ctx.createLinearGradient(R.x, 0, R.x + 120, 0); g.addColorStop(0, 'rgba(8,9,11,1)'); g.addColorStop(1, 'rgba(8,9,11,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, R.x + 120, h);

    // crosshair
    const m = H.mouse;
    if (m && m.x > R.x && m.x < R.x + R.w && m.y > R.y - 30 && m.y < R.y + R.h + 30) {
      const idx = Math.round((m.x - R.x) / step + left - 0.5);
      if (idx >= Math.max(1, Math.ceil(left)) && idx <= r.lastC) {
        const x = Math.round(r.X(idx)) + .5;
        ctx.strokeStyle = 'rgba(245,241,232,0.18)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x, R.y - 20); ctx.lineTo(x, R.y + R.h + 20); ctx.moveTo(R.x, Math.round(m.y) + .5); ctx.lineTo(R.x + R.w, Math.round(m.y) + .5); ctx.stroke(); ctx.setLineDash([]);
        const p = H.yMax - (m.y - R.y) / R.h * (H.yMax - H.yMin);
        tag(ctx, R.x + R.w + 4, m.y, fmt(p, 1), '#f5f1e8', 'rgba(21,24,29,1)');
        showTip(idx, m);
      } else hideTip();
    } else hideTip();

    updatePanel(r.lastC, now);
  }

  function showTip(i, m) {
    const c = H.C[i], A = H.A, tip = $('#tip');
    const pos = c.c > A.up[i] ? 'Above Band' : c.c < A.lo[i] ? 'Below Band' : 'Inside Band';
    const tr = A.trend[i] === 1 ? 'Rising' : A.trend[i] === -1 ? 'Falling' : 'Flat';
    const st = A.signals.find(s => s.i === i) ? (A.signals.find(s => s.i === i).dir === 1 ? 'BUY signal' : 'SELL signal') : A.alerts[i] ? 'Setup candle' : A.state[i] === 'trade' ? 'In trade' : A.state[i] === 'setup' ? 'Setup armed' : 'Scanning';
    const key = i + '|' + st;
    if (tip._k !== key) {
      tip._k = key;
      tip.innerHTML = `<div class="tt">${stampOf(i)} · ${st}</div>
        <div class="row"><span>O</span><b>${fmt(c.o, 1)}</b></div><div class="row"><span>H</span><b>${fmt(c.h, 1)}</b></div>
        <div class="row"><span>L</span><b>${fmt(c.l, 1)}</b></div><div class="row"><span>C</span><b>${fmt(c.c, 1)}</b></div>
        <div class="row" style="margin-top:4px"><span>Band</span><b>${tr}</b></div><div class="row"><span>Price</span><b>${pos}</b></div>`;
    }
    const hr = $('#heroChart').getBoundingClientRect();
    let x = m.x + 18, y = m.y - 150; if (x + 190 > hr.width) x = m.x - 200; if (y < 70) y = m.y + 20;
    tip.style.transform = `translate(${x}px,${y}px)`; tip.style.opacity = 1;
  }
  function hideTip() { const t = $('#tip'); if (t.style.opacity !== '0') t.style.opacity = 0; }

  function updatePanel(lastC, now) {
    const A = H.A, C = H.C; if (lastC < 0) return;
    const st = A.state[lastC], tr = A.trend[lastC];
    let s = 'scan', note;
    const sigNow = A.signals.find(x => x.i === lastC);
    if (sigNow || (H.confirmAt >= 0 && lastC - H.confirmAt < 2 && A.state[lastC] === 'trade')) {
      s = 'confirm'; const q = sigNow || H.latest;
      note = `Confirmed. <b>${q.dir === 1 ? 'BUY' : 'SELL'} @ ${fmt(q.entry, 1)}</b>. Stop and target were fixed before entry.`;
    } else if (st === 'setup') {
      s = 'observe';
      note = `Price is inside the Band. Setup armed. A close ${tr === -1 ? 'below' : 'above'} <b>${fmt(A.trigger[lastC], 1)}</b> confirms a ${tr === -1 ? 'sell' : 'buy'}.`;
    } else if (st === 'trade') {
      s = 'act'; note = 'In trade. It exits only at the stop or the target. No discretion, no moving the stop.';
    } else {
      note = tr === 1 ? 'Band rising. Waiting for price to <b>pull back into the Band</b> before looking for a buy.'
        : tr === -1 ? 'Band falling. Waiting for price to <b>rally into the Band</b> before looking for a sell.'
        : 'Band is flat. No trend means <b>no trade</b>. The algorithm stays out.';
    }
    const sig = H.pin || H.latest;
    const last = C[lastC].c;
    let live = null;
    if (sig) {
      const closed = sig.exitI != null && sig.exitI <= lastC;
      const ref = closed ? sig.exitPx : last;
      live = { closed, R: closed ? sig.R : (ref - sig.entry) * sig.dir / sig.risk };
    }
    const key = s + note + (sig ? sig.i : '') + (live ? live.R.toFixed(2) + live.closed : '');
    if (key === H.panelKey) return; H.panelKey = key;
    $$('#states span').forEach(el => el.classList.toggle('on', el.dataset.s === s));
    $('#stateNote').innerHTML = note;
    $('#sigTitle').textContent = H.pin ? 'Pinned signal' : 'Latest signal';
    if (!sig) { $('#sigBody').innerHTML = '<p class="empty">No signal yet. The Band is waiting.</p>'; return; }
    const buy = sig.dir === 1;
    const pos = clamp((live.R + 1) / (CFG.rr + 1), 0, 1) * 100;
    const stTxt = live.closed ? (sig.R > 0 ? 'Target hit' : 'Stopped out') : 'Open';
    const stCol = live.closed ? (sig.R > 0 ? 'var(--buy)' : 'var(--sell)') : 'var(--gold-hi)';
    $('#sigBody').innerHTML = `
      <div class="sig-top"><span class="badge ${buy ? 'buy' : 'sell'}">${buy ? '▲ BUY' : '▼ SELL'}</span><span class="mono" style="font-size:10px">NIFTY 50 · SIM</span><span class="sig-date">${stampOf(sig.i)}</span></div>
      <dl class="lv"><dt>Entry</dt><dd>${fmt(sig.entry)}</dd><dt>Stop-loss</dt><dd class="r">${fmt(sig.sl)}</dd><dt>Target</dt><dd class="g">${fmt(sig.tgt)}</dd><dt>Risk : Reward</dt><dd>1 : ${CFG.rr} · ${fmt(sig.risk, 1)} pts</dd></dl>
      <div class="rbar"><div class="track"></div><div class="mark"></div><div class="dot" style="left:${pos}%"></div>
        <span class="lbl" style="left:0">SL −1R</span><span class="lbl" style="left:33.333%;transform:translateX(-50%)">ENTRY</span><span class="lbl" style="right:0">TGT +${CFG.rr}R</span></div>
      <div class="status"><span class="st" style="color:${stCol}">● ${stTxt}</span><span class="pnl" style="color:${live.R >= 0 ? 'var(--buy)' : 'var(--sell)'}">${live.R >= 0 ? '+' : '−'}${Math.abs(live.R).toFixed(2)}R</span></div>`;
  }

  // hero interactions
  heroCv.addEventListener('pointermove', e => { const r = heroCv.getBoundingClientRect(); H.mouse = { x: e.clientX - r.left, y: e.clientY - r.top }; }, { signal });
  heroCv.addEventListener('pointerleave', () => { H.mouse = null; }, { signal });
  heroCv.addEventListener('click', e => {
    const r = heroCv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 22;
    for (const s of H.A.signals) if (s._mx != null && s.i <= H.lastC) { const d = Math.hypot(s._mx - x, s._my - y); if (d < bd) { bd = d; best = s; } }
    if (best) { H.pin = best; $('#unpin').hidden = false; H.panelKey = ''; }
  });
  $('#unpin').addEventListener('click', () => { H.pin = null; $('#unpin').hidden = true; H.panelKey = ''; }, { signal });
  $$('[data-mode]').forEach(b => b.addEventListener('click', () => { $$('[data-mode]').forEach(x => x.classList.toggle('on', x === b)); H.mode = b.dataset.mode; heroReset(); }, { signal }));
  $$('[data-layer]').forEach(b => b.addEventListener('click', () => { b.classList.toggle('on'); H.layers[b.dataset.layer] = b.classList.contains('on'); }, { signal }));
  const PAUSE_SVG = '<svg viewBox="0 0 12 12" fill="currentColor"><rect x="2" y="1" width="3" height="10"/><rect x="7" y="1" width="3" height="10"/></svg>';
  const PLAY_SVG = '<svg viewBox="0 0 12 12" fill="currentColor"><path d="M3 1.5v9l7.5-4.5z"/></svg>';
  function setPlaying(p) { H.playing = p; $('#playBtn').innerHTML = p ? PAUSE_SVG : PLAY_SVG; $('#playBtn').setAttribute('aria-label', p ? 'Pause' : 'Play'); $('#liveTag').classList.toggle('paused', !p); }
  $('#playBtn').addEventListener('click', () => setPlaying(!H.playing), { signal });
  $('#restartBtn').addEventListener('click', () => heroReset(), { signal });
  document.addEventListener('keydown', e => { if (e.code === 'Space' && e.target === document.body && H.visible) { e.preventDefault(); setPlaying(!H.playing); } }, { signal });

  /* ============================================================
     DEMO SETUPS (shared by step cards + walkthrough)
     ============================================================ */
  function findDemo(dir) {
    for (let seed = dir === 1 ? 7 : 11; seed < 900; seed += 13) {
      const C = genSeries(420, seed, dir === 1 ? 'up' : 'down', 21000);
      const A = runBand(C);
      const s = A.signals.find(s => s.dir === dir && s.R > 0 && s.setupI > 120 && s.exitI - s.i >= 6 && s.exitI - s.i <= 24 && s.i - s.setupI >= 1 && s.i - s.setupI <= 4 && A.alerts.slice(s.setupI - 32, s.setupI).every(v => v === 0) && A.trend.slice(s.setupI - 26, s.setupI).every(v => v === dir));
      if (s) {
        const a = s.setupI - 34, b = s.exitI + 5;
        let mn = Infinity, mx = -Infinity;
        for (let i = a; i <= b; i++) { mn = Math.min(mn, C[i].l, A.lo[i], s.sl); mx = Math.max(mx, C[i].h, A.up[i], s.tgt); }
        const p = (mx - mn) * 0.1;
        return { C, A, s, a, b, yMin: mn - p, yMax: mx + p };
      }
    }
  }
  const DEMO = { 1: findDemo(1), '-1': findDemo(-1) };

  /* step cards: each loops its own stage of the same trade, zoomed to that stage */
  function miniWin(D, stage) {
    const s = D.s; D._w = D._w || {};
    if (D._w[stage]) return D._w[stage];
    const a = stage === 'observe' ? s.setupI - 30 : stage === 'confirm' ? s.setupI - 22 : s.i - 16;
    const b = stage === 'observe' ? s.i + 3 : stage === 'confirm' ? s.i + 8 : s.exitI + 5;
    let mn = Infinity, mx = -Infinity;
    for (let i = a; i <= b; i++) { mn = Math.min(mn, D.C[i].l, D.A.lo[i]); mx = Math.max(mx, D.C[i].h, D.A.up[i]); }
    if (stage === 'act') { mn = Math.min(mn, s.sl, s.tgt); mx = Math.max(mx, s.sl, s.tgt); }
    const p = (mx - mn) * 0.12;
    return (D._w[stage] = { a, b, yMin: mn - p, yMax: mx + p });
  }
  const minis = $$('.mini').map(cv => ({ cv, stage: cv.dataset.stage, vis: false, t0: performance.now() }));
  function miniFrame(now) {
    const D = DEMO[1]; if (!D) return;
    for (const m of minis) {
      if (!m.vis) continue;
      const { ctx, w, h } = fit(m.cv); ctx.clearRect(0, 0, w, h);
      const s = D.s, T = ((now - m.t0) / 1000) % 6.5;
      const p = clamp(T / 4.6, 0, 1);
      let from, to, layers = { band: true, guide: false, levels: false, setups: true }, pulse = new Map();
      const W0 = miniWin(D, m.stage);
      if (m.stage === 'observe') { from = W0.a + 6; to = s.i; }
      else if (m.stage === 'confirm') { from = s.setupI - 1; to = s.i + 4; }
      else { from = s.i + 1; to = s.exitI + 2.5; layers.levels = true; }
      const cursor = from + (to - from) * easeOut(p);
      if (m.stage !== 'observe' && cursor > s.i + 1) pulse.set(s.i, m.t0 + ((s.i + 1 - from) / (to - from)) * 4600 + Math.floor((now - m.t0) / 6500) * 6500);
      const win = miniWin(D, m.stage);
      const rect = { x: 10, y: 34, w: w - 20, h: h - 56 }, step = rect.w / (win.b - win.a + 1);
      drawChart(ctx, { C: D.C, A: D.A, rect, left: win.a, step, cursor, yMin: win.yMin, yMax: win.yMax, layers, t: now, pulse, activeLabels: false });
      // stage caption chip
      ctx.font = `500 9.5px ${MONO}`;
      const cap = m.stage === 'observe' ? (Math.floor(cursor) > s.setupI ? 'SETUP ARMED' : 'BAND RISING · WAITING') : m.stage === 'confirm' ? (Math.floor(cursor) > s.i ? 'CLOSE > TRIGGER · BUY' : 'WATCHING TRIGGER') : (Math.floor(cursor) > s.exitI ? 'TARGET HIT · +2R' : 'STOP & TARGET FIXED');
      tag(ctx, 14, 16, cap, '#1a1407', Math.floor(cursor) > (m.stage === 'act' ? s.exitI : m.stage === 'confirm' ? s.i : s.setupI) ? COL.goldHi : 'rgba(214,181,116,0.35)');
    }
  }

  /* walkthrough */
  const AN = { dir: 1, pos: 0, playing: false, vis: false, pulse: new Map(), lastStage: '' };
  const anatCv = $('#anatCanvas'), anatRange = $('#anatRange');
  function anatGeom(w, h, D) {
    const narrow = w < 560, left = D.a + (narrow ? 14 : 0), padR = narrow ? 120 : 150;
    const rect = { x: 24, y: 30, w: w - 24 - padR, h: h - 60 };
    return { rect, left, step: rect.w / (D.b - left + 3) };
  }
  function anatBounds() { const D = DEMO[AN.dir]; return { D, from: D.a + 16, to: D.b + 0.999 }; }
  function anatCursor() { const { from, to } = anatBounds(); return from + (to - from) * AN.pos; }
  function stageOf(D, k) { const s = D.s; return k < s.setupI ? 'trend' : k < s.i ? 'observe' : k < s.i + 2 ? 'confirm' : k < s.exitI ? 'act' : 'exit'; }
  function anatSetPos(p) { AN.pos = clamp(p, 0, 1); anatRange.value = Math.round(AN.pos * 1000); anatRange.style.setProperty('--p', (AN.pos * 100) + '%'); }
  function anatFrame(now, dt) {
    if (AN.playing) { AN.pos += dt / 9; if (AN.pos >= 1) { AN.pos = 1; AN.playing = false; $('#anatPlay').innerHTML = PLAY_SVG; } anatSetPos(AN.pos); }
    if (!AN.vis) return;
    const { D } = anatBounds(), s = D.s;
    const { ctx, w, h } = fit(anatCv); ctx.clearRect(0, 0, w, h);
    const cursor = anatCursor(), k = Math.floor(cursor) - 1;
    if (k >= s.i && !AN.pulse.has(s.i)) AN.pulse.set(s.i, now);
    if (k < s.i) AN.pulse.delete(s.i);
    const { rect, left, step } = anatGeom(w, h, D);
    drawChart(ctx, { C: D.C, A: D.A, rect, left, step, cursor, yMin: D.yMin, yMax: D.yMax, layers: { band: true, guide: true, levels: true, setups: true }, t: now, pulse: AN.pulse, axis: false, scan: true });
    // stage narration
    const st = stageOf(D, k);
    const trigNow = st === 'observe' && D.A.trigger[k] != null ? D.A.trigger[k] : s.trig;
    const skey = st + AN.dir + (st === 'observe' ? trigNow : '');
    if (skey !== AN.lastStage) {
      const stageChanged = !AN.lastStage.startsWith(st + AN.dir); AN.lastStage = skey;
      const buy = s.dir === 1, B = x => `<b>${fmt(x, 1)}</b>`;
      const txt = {
        trend: buy ? 'The Band is rising and price is riding above it. The direction is clear. Now the algorithm <em>waits</em> for a better price.' : 'The Band is falling and price sits below it. The direction is down. Now the algorithm waits for a rally back into the Band.',
        observe: buy ? `Price pulls back into the Band without closing below it. The gold candle arms a setup, and its high ${B(trigNow)} becomes the trigger. A new gold candle resets it.` : `Price rallies into the Band without closing above it. The gold candle arms a setup, and its low ${B(trigNow)} becomes the trigger. A new gold candle resets it.`,
        confirm: `A daily close ${buy ? 'above' : 'below'} the trigger confirms it. ${buy ? 'BUY' : 'SELL'} at ${B(s.entry)}. No confirmation would have meant no trade.`,
        act: `Stop ${B(s.sl)} sits beyond the setup ${buy ? 'low' : 'high'}. Risk is ${B(s.risk)} points. Target ${B(s.tgt)} is 2× that risk. Now it's hands off.`,
        exit: `Target reached: <b>+2R</b>. One unit risked, two earned. If the stop had been hit instead, the loss would have been capped at 1R.`
      }[st];
      const n = $('#narr'); if (stageChanged) { n.style.opacity = 0; setTimeout(() => { if (alive) { n.innerHTML = txt; n.style.opacity = 1; } }, 140); } else n.innerHTML = txt;
      const order = ['trend', 'observe', 'confirm', 'act', 'exit'], idx = order.indexOf(st);
      $$('#anatStages button').forEach(b => { const j = order.indexOf(b.dataset.k); b.classList.toggle('on', j === idx); b.classList.toggle('done', j < idx); });
      $$('#rules li').forEach(li => li.classList.toggle('on', li.dataset.k === st));
    }
  }
  anatRange.addEventListener('input', () => { AN.playing = false; $('#anatPlay').innerHTML = PLAY_SVG; anatSetPos(anatRange.value / 1000); }, { signal });
  $('#anatPlay').addEventListener('click', () => { if (AN.pos >= 1) anatSetPos(0); AN.playing = !AN.playing; $('#anatPlay').innerHTML = AN.playing ? PAUSE_SVG : PLAY_SVG; }, { signal });
  $$('#anatStages button').forEach(b => b.addEventListener('click', () => {
    const { D, from, to } = anatBounds(), s = D.s;
    const target = { trend: s.setupI - 6, observe: s.setupI + 1, confirm: s.i + 1.6, act: s.i + 4, exit: s.exitI + 2.5 }[b.dataset.k];
    AN.playing = false; $('#anatPlay').innerHTML = PLAY_SVG; anatSetPos((target - from) / (to - from));
  }, { signal }));
  $$('[data-dir]').forEach(b => b.addEventListener('click', () => { $$('[data-dir]').forEach(x => x.classList.toggle('on', x === b)); AN.dir = +b.dataset.dir; AN.lastStage = ''; AN.pulse.clear(); anatSetPos(0); AN.playing = true; $('#anatPlay').innerHTML = PAUSE_SVG; }, { signal }));
  // drag on canvas to scrub
  let drag = false;
  const scrubTo = e => { const r = anatCv.getBoundingClientRect(); const { D, from, to } = anatBounds(); const G = anatGeom(r.width, r.height, D); const idx = G.left + (e.clientX - r.left - G.rect.x) / G.step - 0.5; AN.playing = false; $('#anatPlay').innerHTML = PLAY_SVG; anatSetPos((idx - from) / (to - from)); };
  anatCv.addEventListener('pointerdown', e => { drag = true; anatCv.setPointerCapture(e.pointerId); scrubTo(e); }, { signal });
  anatCv.addEventListener('pointermove', e => { if (drag) scrubTo(e); }, { signal });
  anatCv.addEventListener('pointerup', () => { drag = false; }, { signal });

  /* ============================================================
     RESULTS — back-test on simulated data
     ============================================================ */
  // To show a real back-test instead, set RESULTS_OVERRIDE to an array of trade results in R, e.g. [2,-1,-1,2,...]
  const RESULTS_OVERRIDE = null;
  const RS = { seed: 2024, trades: [], anim: 0, vis: false, started: false, hover: -1 };
  function backtest(seed) {
    if (RESULTS_OVERRIDE) return RESULTS_OVERRIDE.slice();
    const out = [], modes = ['mixed', 'up', 'down', 'mixed'];
    for (let k = 0; k < 18; k++) {
      const C = genSeries(700, seed * 131 + k * 17, modes[k % modes.length], 18000 + k * 400);
      runBand(C).signals.forEach(s => { if (s.R != null) out.push(s.R); });
    }
    return out;
  }
  function stats(T) {
    let eq = 0, peak = 0, dd = 0, won = 0, lost = 0, wins = 0;
    const curve = [0];
    for (const r of T) { eq += r; curve.push(eq); peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq); if (r > 0) { won += r; wins++; } else lost += -r; }
    return { n: T.length, win: T.length ? wins / T.length * 100 : 0, exp: T.length ? eq / T.length : 0, pf: lost ? won / lost : 0, dd, curve };
  }
  function runResults(seed) {
    RS.trades = backtest(seed); RS.st = stats(RS.trades); RS.anim = 0; RS.t0 = performance.now();
    countUp('trades', RS.st.n, 0); countUp('win', RS.st.win, 1); countUp('exp', RS.st.exp, 2, true); countUp('pf', RS.st.pf, 2); countUp('dd', -RS.st.dd, 0);
  }
  function countUp(k, v, d, signed) {
    const el = $(`[data-k="${k}"]`), t0 = performance.now(), dur = 1600;
    const tick = now => { const p = easeOut(clamp((now - t0) / dur, 0, 1)), x = v * p; el.textContent = (signed && x > 0 ? '+' : '') + (x < 0 ? '−' : '') + Math.abs(x).toFixed(d); if (p < 1 && alive) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  const eqCv = $('#eqCanvas'), rCv = $('#rCanvas');
  function eqFrame(now) {
    if (!RS.vis || !RS.st) return;
    const p = easeOut(clamp((now - RS.t0) / 2200, 0, 1));
    const { ctx, w, h } = fit(eqCv); ctx.clearRect(0, 0, w, h);
    const cv = RS.st.curve, n = cv.length - 1;
    const mn = Math.min(0, ...cv), mx = Math.max(1, ...cv), pad = (mx - mn) * 0.1;
    const R = { x: 44, y: 14, w: w - 54, h: h - 40 };
    const X = i => R.x + i / Math.max(1, n) * R.w, Y = v => R.y + (mx + pad - v) / (mx - mn + 2 * pad) * R.h;
    // grid
    ctx.font = `10px ${MONO}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    const span = mx - mn, stp = span > 60 ? 20 : span > 30 ? 10 : 5;
    for (let v = Math.ceil((mn - pad) / stp) * stp; v <= mx + pad; v += stp) {
      const y = Math.round(Y(v)) + .5; ctx.strokeStyle = v === 0 ? 'rgba(245,241,232,0.2)' : 'rgba(245,241,232,0.05)'; ctx.beginPath(); ctx.moveTo(R.x, y); ctx.lineTo(R.x + R.w, y); ctx.stroke();
      ctx.fillStyle = 'rgba(245,241,232,0.32)'; ctx.fillText((v > 0 ? '+' : '') + v + 'R', R.x - 8, y);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let i = 0; i <= n; i += Math.max(10, Math.round(n / 8 / 10) * 10)) ctx.fillText('#' + i, X(i), R.y + R.h + 10);
    const upto = Math.max(1, Math.floor(n * p));
    // drawdown shading
    let peak = 0; ctx.fillStyle = 'rgba(240,100,100,0.045)';
    for (let i = 1; i <= upto; i++) { peak = Math.max(peak, cv[i - 1]); if (cv[i] < peak) { ctx.fillRect(X(i - 1), Y(peak), X(i) - X(i - 1) + .5, Y(cv[i]) - Y(peak)); } }
    // area
    ctx.beginPath(); ctx.moveTo(X(0), Y(0)); for (let i = 0; i <= upto; i++) ctx.lineTo(X(i), Y(cv[i])); ctx.lineTo(X(upto), Y(0)); ctx.closePath();
    const g = ctx.createLinearGradient(0, R.y, 0, R.y + R.h); g.addColorStop(0, 'rgba(214,181,116,0.22)'); g.addColorStop(1, 'rgba(214,181,116,0)'); ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.shadowColor = 'rgba(214,181,116,0.8)'; ctx.shadowBlur = 12; ctx.strokeStyle = COL.goldHi; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
    ctx.beginPath(); for (let i = 0; i <= upto; i++) i ? ctx.lineTo(X(i), Y(cv[i])) : ctx.moveTo(X(i), Y(cv[i])); ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.arc(X(upto), Y(cv[upto]), 4, 0, Math.PI * 2); ctx.fillStyle = COL.goldHi; ctx.fill();
    // hover
    const tip = $('#eqTip');
    if (RS.hover >= 0 && p >= 1) {
      const i = RS.hover, x = X(i), y = Y(cv[i]);
      ctx.strokeStyle = 'rgba(245,241,232,0.2)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x, R.y); ctx.lineTo(x, R.y + R.h); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fillStyle = COL.goldHi; ctx.fill(); ctx.strokeStyle = '#08090b'; ctx.lineWidth = 2; ctx.stroke();
      const r = i > 0 ? RS.trades[i - 1] : 0;
      tip.innerHTML = `Trade <b>#${i}</b> · ${i ? `<b style="color:${r > 0 ? 'var(--buy)' : 'var(--sell)'}">${r > 0 ? '+' : '−'}${Math.abs(r)}R</b> · ` : ''}Total <b>${cv[i] >= 0 ? '+' : '−'}${Math.abs(cv[i])}R</b>`;
      tip.style.left = (eqCv.offsetLeft + clamp(x, 80, w - 120)) + 'px'; tip.style.top = (eqCv.offsetTop + y - 42) + 'px'; tip.style.transform = 'translateX(-50%)'; tip.style.opacity = 1;
    } else tip.style.opacity = 0;
    // R strip
    const r2 = fit(rCv); const c2 = r2.ctx; c2.clearRect(0, 0, r2.w, r2.h);
    const bw = R.w / Math.max(1, RS.trades.length), mid = r2.h * 0.62;
    for (let i = 0; i < Math.min(upto, RS.trades.length); i++) {
      const r = RS.trades[i], hh = r > 0 ? mid * 0.9 * (r / CFG.rr) : (r2.h - mid) * 0.9 * (-r);
      c2.fillStyle = r > 0 ? rgba(COL.buy, RS.hover === i + 1 ? 1 : .7) : rgba(COL.sell, RS.hover === i + 1 ? 1 : .6);
      c2.fillRect(R.x + i * bw + bw * .15, r > 0 ? mid - hh : mid, Math.max(1, bw * .7), hh);
    }
    c2.fillStyle = 'rgba(245,241,232,0.32)'; c2.font = `10px ${MONO}`; c2.textAlign = 'right'; c2.textBaseline = 'middle';
    c2.fillText('+2R', R.x - 8, mid * 0.2); c2.fillText('−1R', R.x - 8, r2.h - 6);
    RS.R = R; RS.X = X;
  }
  eqCv.addEventListener('pointermove', e => { if (!RS.R) return; const r = eqCv.getBoundingClientRect(); const n = RS.st.curve.length - 1; RS.hover = clamp(Math.round((e.clientX - r.left - RS.R.x) / RS.R.w * n), 0, n); }, { signal });
  eqCv.addEventListener('pointerleave', () => RS.hover = -1, { signal });
  $('#rerun').addEventListener('click', () => { RS.seed += 1; runResults(RS.seed); }, { signal });

  /* ============================================================
     LOOP, VISIBILITY, LAYOUT
     ============================================================ */
  let prev = performance.now();
  function loop(now) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    rafId = requestAnimationFrame(loop);
    for (const fn of [() => heroFrame(now), () => miniFrame(now), () => anatFrame(now, dt), () => eqFrame(now)]) { try { fn(); } catch (err) { console.error(err); } }
  }
  const io = new IntersectionObserver(es => es.forEach(e => {
    const t = e.target;
    if (t.id === 'heroChart') H.visible = e.isIntersecting;
    else if (t.id === 'anatCanvas') { AN.vis = e.isIntersecting; if (e.isIntersecting && !AN.started) { AN.started = true; AN.playing = true; $('#anatPlay').innerHTML = PAUSE_SVG; } }
    else if (t.id === 'eqCanvas') { RS.vis = e.isIntersecting; if (e.isIntersecting && !RS.started) { RS.started = true; runResults(RS.seed); } }
    else { const m = minis.find(m => m.cv === t); if (m) { if (e.isIntersecting && !m.vis) m.t0 = performance.now(); m.vis = e.isIntersecting; } }
  }), { threshold: 0.15 });
  [$('#heroChart'), anatCv, eqCv, ...minis.map(m => m.cv)].forEach(el => io.observe(el));
  const ro = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); ro.unobserve(e.target); } }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  $$('.reveal').forEach(el => ro.observe(el));
  $$('.card').forEach(c => c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px'); }, { signal }));
  window.addEventListener('scroll', () => $('#nav').classList.toggle('solid', window.scrollY > 40), { passive: true, signal });
  window.addEventListener('resize', heroLayout, { signal });
  $('#yr').textContent = new Date().getFullYear();

  heroReset(41);
  heroLayout();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (alive) heroLayout(); });
  anatSetPos(0);
  rafId = requestAnimationFrame(loop);

  return () => {
    alive = false;
    cancelAnimationFrame(rafId);
    controller.abort();
    io.disconnect();
    ro.disconnect();
  };
}
