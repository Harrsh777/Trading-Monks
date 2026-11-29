"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Emblem } from "../landing-page";
import { startDark50Band } from "./engine";
import "./dark-50-bands.css";

/*
 * Dark 50 Band: proprietary signal showcase. The markup is static; the canvas
 * engine (./engine.js) takes it over after mount and owns the live panels.
 */
export function Dark50Bands({ registration, fontClassName }: { registration: string; fontClassName: string }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const mono = getComputedStyle(root).getPropertyValue("--mono").trim();
    return startDark50Band(root, mono);
  }, []);

  return (
    <div ref={rootRef} className={`d50 ${fontClassName}`}>
      <div className="grain" aria-hidden="true"></div>

      <header className="nav" id="nav">
        <Link href="/" className="brand" aria-label="Trading Monks home">
          <Emblem className="d50-emblem" />
          Trading Monks
        </Link>
        <nav className="nav-links" aria-label="Sections">
          <a href="#method">How it works</a><a href="#why">Why Trading Monks</a><a href="#results">Results</a>
        </nav>
        <span className="reg">SEBI Registered RA</span>
        <a href="#contact" className="btn btn-gold">Request access <span className="arr">→</span></a>
      </header>

      {/* ================= HERO ================= */}
      <section className="hero" id="top">
        <div className="hero-copy">
          <div className="eyebrow"><span className="dot"></span><span className="mono">Proprietary signal engine · Daily timeframe</span></div>
          <h1>Dark 50 <em>Band</em></h1>
          <p className="lede">The market moves in waves. The Band reads the trend, <b>waits for price to come back to it</b>, and acts only when price confirms. Every signal has its stop and target set before entry.</p>
        </div>

        <div className="hero-chart" id="heroChart">
          <canvas id="heroCanvas" aria-label="Animated candlestick chart with Dark 50 Band signals (simulated data)" role="img"></canvas>
          <div className="tip" id="tip"></div>
        </div>

        <aside className="panel" id="panel" aria-live="polite">
          <div className="p-head"><span className="mono">Algorithm state</span><span className="live" id="liveTag"><i></i>Live · simulated</span></div>
          <div className="states" id="states"><span data-s="scan">Scan</span><span data-s="observe">Observe</span><span data-s="confirm">Confirm</span><span data-s="act">Act</span></div>
          <p className="state-note" id="stateNote">Reading the Band…</p>
          <div className="p-sep"></div>
          <div className="p-head"><span className="mono" id="sigTitle">Latest signal</span><button className="unpin" id="unpin" hidden>Back to live ✕</button></div>
          <div id="sigBody"><p className="empty">No signal yet. The Band is waiting.</p></div>
          <div className="log-wrap">
            <div className="p-sep"></div>
            <span className="mono">Event log</span>
            <ol className="log" id="log"></ol>
          </div>
        </aside>

        <div className="controls" id="controls">
          <div className="seg" role="group" aria-label="Market scenario">
            <button className="on" data-mode="mixed">Mixed</button><button data-mode="up">Uptrend</button><button data-mode="down">Downtrend</button><button data-mode="range">Choppy</button>
          </div>
          <div className="seg" role="group" aria-label="Playback">
            <button className="icon" id="playBtn" aria-label="Pause"><svg viewBox="0 0 12 12" fill="currentColor"><rect x="2" y="1" width="3" height="10"/><rect x="7" y="1" width="3" height="10"/></svg></button>
            <button className="icon" id="restartBtn" aria-label="New data"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M10 6a4 4 0 1 1-1.2-2.85"/><path d="M9.2 1v2.4H6.8"/></svg></button>
          </div>
          <div className="seg" role="group" aria-label="Layers">
            <button className="on" data-layer="band">Band</button><button className="on" data-layer="guide">Guide</button><button className="on" data-layer="levels">Levels</button><button className="on" data-layer="setups">Setups</button>
          </div>
          <div className="legend" aria-hidden="true">
            <span><i className="bd"></i>Band</span><span><i className="sq"></i>Setup</span><span><i className="tri-u"></i>Buy</span><span><i className="tri-d"></i>Sell</span>
          </div>
        </div>
        <p className="sim-note">Simulated price data for demonstration · Not live market data · Not a recommendation · Hover the chart · Click a signal to inspect it</p>
      </section>

      {/* ================= METHOD ================= */}
      <section className="block" id="method">
        <div className="sec-head">
          <div className="reveal"><span className="mono">01 — How the Band works</span><h2>Three steps.<br /><em>No guesswork.</em></h2></div>
          <p className="reveal d1">Most losses come from acting too early or chasing too late. The Band gives every decision the same order: see the trend, wait for confirmation, then act with the risk already defined.</p>
        </div>

        <div className="steps">
          <article className="step reveal">
            <canvas className="mini" data-stage="observe" aria-label="Animation: price pulls back into a rising band"></canvas>
            <div className="n"><span className="mono">Step 01</span><span className="arrow-c">OBSERVE</span></div>
            <h3>Observe</h3>
            <p>The Band is a 50-day average wrapped in a volatility envelope. When it slopes up, we only look for buys. When price pulls back into it, the candle turns <span style={{ color: "var(--gold)" }}>gold</span>. A setup is armed.</p>
          </article>
          <article className="step reveal d1">
            <canvas className="mini" data-stage="confirm" aria-label="Animation: price closes above the trigger line and a buy signal fires"></canvas>
            <div className="n"><span className="mono">Step 02</span><span className="arrow-c">CONFIRM</span></div>
            <h3>Confirm</h3>
            <p>The setup candle&apos;s high becomes the trigger. A daily close above it confirms the buy. If price closes through the band, or nothing happens within six sessions, the setup is cancelled.</p>
          </article>
          <article className="step reveal d2">
            <canvas className="mini" data-stage="act" aria-label="Animation: entry, stop-loss and target levels with price reaching target"></canvas>
            <div className="n"><span className="mono">Step 03</span><span className="arrow-c">ACT</span></div>
            <h3>Act</h3>
            <p>The stop goes beyond the setup&apos;s extreme. The target is twice the risk. Both are fixed before entry, and nothing gets moved afterwards. The trade ends at one level or the other.</p>
          </article>
        </div>

        <div className="anat">
          <div className="anat-chart reveal">
            <div className="anat-top">
              <h3>Scrub through one trade</h3>
              <div className="seg" role="group" aria-label="Signal direction"><button className="on" data-dir="1">Buy setup</button><button data-dir="-1">Sell setup</button></div>
            </div>
            <canvas id="anatCanvas" aria-label="Interactive walkthrough of a single signal"></canvas>
            <div className="scrub">
              <button className="play" id="anatPlay" aria-label="Play walkthrough"><svg viewBox="0 0 12 12" fill="currentColor"><path d="M3 1.5v9l7.5-4.5z"/></svg></button>
              <input type="range" id="anatRange" min="0" max="1000" defaultValue={0} aria-label="Scrub through the trade" />
            </div>
            <div className="stages" id="anatStages">
              <button data-k="trend">Trend</button><button data-k="observe">Observe</button><button data-k="confirm">Confirm</button><button data-k="act">Act</button><button data-k="exit">Exit</button>
            </div>
            <p className="narr" id="narr"></p>
          </div>
          <div className="rules reveal d1">
            <span className="mono">The rulebook</span>
            <ol id="rules">
              <li data-k="trend"><h4>Trend first</h4><p>The Band must be sloping, the 20-day guide must be on the same side, and price must have recently traded fully outside the Band.</p></li>
              <li data-k="observe"><h4>Wait for the pullback</h4><p>Price returns into the Band without closing through it. That candle arms the setup, and its high (or low, for sells) becomes the trigger.</p></li>
              <li data-k="confirm"><h4>Demand confirmation</h4><p>A close beyond the trigger within 6 sessions fires the signal. If that doesn&apos;t happen, the setup expires.</p></li>
              <li data-k="act"><h4>Define risk first</h4><p>The stop goes beyond the setup extreme plus a volatility buffer. The target is 2× the risk.</p></li>
              <li data-k="exit"><h4>Let it resolve</h4><p>One position at a time. It exits at the stop or the target. No averaging down, no moving stops.</p></li>
            </ol>
            <p className="fine">Rules shown are for illustration of the method on simulated data.</p>
          </div>
        </div>
      </section>

      <div className="rule-line"></div>

      {/* ================= WHY ================= */}
      <section className="block" id="why">
        <div className="sec-head">
          <div className="reveal"><span className="mono">02 — Why Trading Monks</span><h2>Calm is a <em>process.</em></h2></div>
          <p className="reveal d1">A monk doesn&apos;t chase. We built the Band so the same rules apply on every chart, every day, whatever the headlines are.</p>
        </div>
        <div className="why reveal">
          <div className="card">
            <div className="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></div>
            <span className="k">Discipline</span><h3>Rules, not moods.</h3>
            <p>Every signal comes from the same written ruleset. No tips, no hunches, no revenge trades after a loss.</p>
          </div>
          <div className="card">
            <div className="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M8.5 12.5l2.4 2.4 4.6-5"/></svg></div>
            <span className="k">Risk-first</span><h3>The stop comes before the entry.</h3>
            <p>We define what we can lose before we think about what we can make. Every idea carries a fixed stop and a 1:2 reward-to-risk target.</p>
          </div>
          <div className="card">
            <div className="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg></div>
            <span className="k">Transparency</span><h3>Wins and losses, both on record.</h3>
            <p>You can see exactly why a signal fired and where it will exit. A stopped trade is recorded the same way as a winner.</p>
          </div>
          <div className="card">
            <div className="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3"><rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></div>
            <span className="k">SEBI Registered</span><h3>Regulated research.</h3>
            <p>Trading Monks is a SEBI-registered Research Analyst, accountable under the SEBI (Research Analysts) Regulations, 2014.</p>
          </div>
        </div>
      </section>

      <div className="rule-line"></div>

      {/* ================= RESULTS ================= */}
      <section className="block" id="results">
        <div className="sec-head">
          <div className="reveal"><span className="mono">03 — Results</span><h2>Measured in risk,<br /><em>not in hype.</em></h2></div>
          <p className="reveal d1">Results are measured in R, where 1R is the amount risked on a trade. A 1:2 setup only needs to win more than one trade in three to break even before costs. Everything below is a back-test on simulated data, run live in your browser.</p>
        </div>

        <div className="stats reveal" id="stats">
          <div className="stat"><div className="v"><span data-k="trades">0</span></div><span className="mono">Signals tested</span><div className="sub">across simulated markets</div></div>
          <div className="stat"><div className="v"><span data-k="win">0</span><small>%</small></div><span className="mono">Win rate</span><div className="sub">break-even ≈ 33%</div></div>
          <div className="stat"><div className="v"><span data-k="exp">0</span><small>R</small></div><span className="mono">Avg per trade</span><div className="sub">expectancy before costs</div></div>
          <div className="stat"><div className="v"><span data-k="pf">0</span></div><span className="mono">Profit factor</span><div className="sub">gross won ÷ gross lost</div></div>
          <div className="stat"><div className="v"><span data-k="dd">0</span><small>R</small></div><span className="mono">Max drawdown</span><div className="sub">deepest peak-to-trough</div></div>
        </div>

        <div className="eq-wrap reveal">
          <div className="eq-top">
            <h3>Equity curve <span className="mono" style={{ marginLeft: "10px" }}>cumulative R · trade by trade</span></h3>
            <button className="btn btn-ghost" id="rerun" style={{ padding: "9px 16px", fontSize: "12px" }}>↻ Re-run on new simulated data</button>
          </div>
          <canvas id="eqCanvas" aria-label="Equity curve of back-tested signals on simulated data"></canvas>
          <canvas id="rCanvas" aria-label="Result of each trade in R"></canvas>
          <div className="eq-tip" id="eqTip"></div>
        </div>

        <div className="disclaim reveal">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="12" cy="12" r="9.5"/><path d="M12 7.5v5.5M12 16.2v.3"/></svg>
          <p><strong>Past performance does not guarantee future returns; illustrative only.</strong> These figures come from applying the Dark 50 Band rules to randomly generated price series. They are not real trades, live recommendations or a forecast. Brokerage, taxes, slippage and gaps are not included. Real results can be materially worse.</p>
        </div>

        <div className="r-note reveal">
          <div><b>Why R?</b>Measuring in R removes position size from the picture and shows the quality of the rules themselves.</div>
          <div><b>Why 1:2?</b>A 1:2 ratio means a minority of winners can carry the losers. Losing streaks still happen and are part of the plan.</div>
          <div><b>Why re-run?</b>Every click generates new simulated markets. If an edge only shows up on one dataset, it isn&apos;t really an edge.</div>
        </div>
      </section>

      {/* ================= CLOSE ================= */}
      <section className="closing" id="contact">
        <span className="mono reveal" style={{ color: "var(--gold)" }}>Dark 50 Band · Trading Monks</span>
        <h2 className="reveal d1" style={{ marginTop: "22px" }}>Trade less.<br /><em>Trade with reasons.</em></h2>
        <p className="reveal d2">Get a walkthrough of the Band on the stocks you follow, along with our full research disclosures.</p>
        <div className="hero-cta reveal d3"><Link href="/#contact" className="btn btn-gold">Request a walkthrough <span className="arr">→</span></Link><a href="#method" className="btn btn-ghost">Revisit the method</a></div>
      </section>

      <footer>
        <div>
          <Link href="/" className="brand"><Emblem className="d50-emblem" />Trading Monks</Link>
          <p>SEBI Registered Research Analyst<br />Reg. No. <span className="ph">{registration}</span><br />BASL Membership No. <span className="ph">000000</span></p>
        </div>
        <div className="disc">
          <p>Investments in securities market are subject to market risks. Read all the related documents carefully before investing.</p>
          <p>Registration granted by SEBI, membership of BASL and certification from NISM in no way guarantee performance of the intermediary or provide any assurance of returns to investors.</p>
          <p>All charts and statistics on this page use simulated price data generated in your browser to demonstrate how the Dark 50 Band method works. They do not represent live market data, actual recommendations, or the performance of any security.</p>
          <p>© <span id="yr"></span> Trading Monks. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
