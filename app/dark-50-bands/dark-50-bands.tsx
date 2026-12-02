"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { LandingContent } from "@/lib/content";
import { Emblem, Rich } from "../landing-page";
import { startDark50Band } from "./engine";
import "./dark-50-bands.css";

type Dark50Content = LandingContent["dark50"];
type Head = { eyebrow: string; title: string; titleHighlight: string; intro: string };

/* Bound to the engine and the icon set, so these stay in code (see FIXED_LENGTH_LISTS) */
const STEP_STAGES = [
  { stage: "observe", aria: "Animation: price pulls back into a rising band" },
  { stage: "confirm", aria: "Animation: price closes above the trigger line and a buy signal fires" },
  { stage: "act", aria: "Animation: entry, stop-loss and target levels with price reaching target" },
];
const RULE_KEYS = ["trend", "observe", "confirm", "act", "exit"];
const STAT_KEYS: { key: string; unit?: string }[] = [
  { key: "trades" },
  { key: "win", unit: "%" },
  { key: "exp", unit: "R" },
  { key: "pf" },
  { key: "dd", unit: "R" },
];
const DELAY = ["", " d1", " d2", " d3"];

function CardIcon({ index }: { index: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3">
      {index === 0 && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {index === 1 && (
        <>
          <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
          <path d="M8.5 12.5l2.4 2.4 4.6-5" />
        </>
      )}
      {index === 2 && (
        <>
          <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
      {index === 3 && (
        <>
          <rect x="4" y="3.5" width="16" height="17" rx="2" />
          <path d="M8 8h8M8 12h8M8 16h5" />
        </>
      )}
    </svg>
  );
}

function SectionHead({ head }: { head: Head }) {
  return (
    <div className="sec-head">
      <div className="reveal">
        <span className="mono">{head.eyebrow}</span>
        <h2>
          {head.title}
          <br />
          <em>{head.titleHighlight}</em>
        </h2>
      </div>
      <p className="reveal d1">
        <Rich text={head.intro} />
      </p>
    </div>
  );
}

/*
 * Dark 50 Band: proprietary signal showcase. All copy comes from the content
 * file (admin → Dark 50 Bands); the canvas engine (./engine.js) takes the
 * markup over after mount and owns the live panels.
 */
export function Dark50Bands({
  content: c,
  registration,
  fontClassName,
}: {
  content: Dark50Content;
  registration: string;
  fontClassName: string;
}) {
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
          {c.nav.links.map((link, i) => (
            <a key={i} href={link.href}>{link.label}</a>
          ))}
        </nav>
        {c.nav.badge && <span className="reg">{c.nav.badge}</span>}
        <a href="#contact" className="btn btn-gold">{c.nav.button} <span className="arr">→</span></a>
      </header>

      {/* ================= HERO ================= */}
      <section className="hero" id="top">
        <div className="hero-copy">
          <div className="eyebrow"><span className="dot"></span><span className="mono">{c.hero.eyebrow}</span></div>
          <h1>{c.hero.title} <em>{c.hero.titleHighlight}</em></h1>
          <p className="lede"><Rich text={c.hero.intro} /></p>
        </div>

        <div className="hero-chart" id="heroChart">
          <canvas id="heroCanvas" aria-label="Animated candlestick chart with Dark 50 Band signals (simulated data)" role="img"></canvas>
          <div className="tip" id="tip"></div>
        </div>

        <aside className="panel" id="panel" aria-live="polite">
          <div className="p-head"><span className="mono">Algorithm state</span><span className="live" id="liveTag"><i></i><span id="liveClock"></span></span></div>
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
            <button data-mode="mixed">Mixed</button><button className="on" data-mode="up">Uptrend</button><button data-mode="down">Downtrend</button><button data-mode="range">Choppy</button>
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
        <p className="sim-note">{c.hero.note}</p>
      </section>

      {/* ================= METHOD ================= */}
      <section className="block" id="method">
        <SectionHead head={c.method} />

        <div className="steps">
          {c.method.steps.map((step, i) => (
            <article key={i} className={`step reveal${DELAY[i] ?? ""}`}>
              <canvas className="mini" data-stage={STEP_STAGES[i].stage} aria-label={STEP_STAGES[i].aria}></canvas>
              <div className="n"><span className="mono">{step.label}</span><span className="arrow-c">{step.tag}</span></div>
              <h3>{step.title}</h3>
              <p><Rich text={step.text} /></p>
            </article>
          ))}
        </div>

        <div className="anat">
          <div className="anat-chart reveal">
            <div className="anat-top">
              <h3>{c.method.walkthroughTitle}</h3>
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
            <span className="mono">{c.method.rulesTitle}</span>
            <ol id="rules">
              {c.method.rules.map((rule, i) => (
                <li key={i} data-k={RULE_KEYS[i]}><h4>{rule.title}</h4><p><Rich text={rule.text} /></p></li>
              ))}
            </ol>
            <p className="fine">{c.method.rulesNote}</p>
          </div>
        </div>
      </section>

      <div className="rule-line"></div>

      {/* ================= WHY ================= */}
      <section className="block" id="why">
        <SectionHead head={c.why} />
        <div className="why reveal">
          {c.why.cards.map((card, i) => (
            <div key={i} className="card">
              <div className="ic"><CardIcon index={i} /></div>
              <span className="k">{card.tag}</span><h3>{card.title}</h3>
              <p><Rich text={card.text} /></p>
            </div>
          ))}
        </div>
      </section>

      <div className="rule-line"></div>

      {/* ================= RESULTS ================= */}
      <section className="block" id="results">
        <SectionHead head={c.results} />

        <div className="stats reveal" id="stats">
          {c.results.stats.map((stat, i) => (
            <div key={i} className="stat">
              <div className="v"><span data-k={STAT_KEYS[i].key}>0</span>{STAT_KEYS[i].unit && <small>{STAT_KEYS[i].unit}</small>}</div>
              <span className="mono">{stat.label}</span>
              <div className="sub">{stat.sub}</div>
            </div>
          ))}
        </div>

        <div className="eq-wrap reveal">
          <div className="eq-top">
            <h3>{c.results.chartTitle} <span className="mono" style={{ marginLeft: "10px" }}>{c.results.chartSubtitle}</span></h3>
            <button className="btn btn-ghost" id="rerun" style={{ padding: "9px 16px", fontSize: "12px" }}>{c.results.rerunButton}</button>
          </div>
          <canvas id="eqCanvas" aria-label="Equity curve of back-tested signals on simulated data"></canvas>
          <canvas id="rCanvas" aria-label="Result of each trade in R"></canvas>
          <div className="eq-tip" id="eqTip"></div>
        </div>

        <div className="disclaim reveal">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="12" cy="12" r="9.5"/><path d="M12 7.5v5.5M12 16.2v.3"/></svg>
          <p><strong>{c.results.disclaimerTitle}</strong> <Rich text={c.results.disclaimer} /></p>
        </div>

        <div className="r-note reveal">
          {c.results.notes.map((note, i) => (
            <div key={i}><b>{note.title}</b><Rich text={note.text} /></div>
          ))}
        </div>
      </section>

      <section className="block founder-block">
        <figure className="founder-card reveal">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/founder-banner.jpg" alt="Tradingmonks founders: real money, real traders, real journey" width={1280} height={720} loading="lazy" />
        </figure>
      </section>

      {/* ================= CLOSE ================= */}
      <section className="closing" id="contact">
        <span className="mono reveal" style={{ color: "var(--gold)" }}>{c.closing.eyebrow}</span>
        <h2 className="reveal d1" style={{ marginTop: "22px" }}>{c.closing.title}<br /><em>{c.closing.titleHighlight}</em></h2>
        <p className="reveal d2"><Rich text={c.closing.text} /></p>
        <div className="hero-cta reveal d3"><Link href={c.closing.primaryLink || "/#contact"} className="btn btn-gold">{c.closing.primaryButton} <span className="arr">→</span></Link><a href="#method" className="btn btn-ghost">{c.closing.secondaryButton}</a></div>
      </section>

      <footer>
        <div>
          <Link href="/" className="brand"><Emblem className="d50-emblem" />Trading Monks</Link>
          <p>
            {c.footer.credentials}<br />Reg. No. <span className="ph">{registration}</span>
            {c.footer.membership && (<><br />{c.footer.membership}</>)}
          </p>
        </div>
        <div className="disc">
          {c.footer.disclaimers.map((text, i) => (
            <p key={i}><Rich text={text} /></p>
          ))}
          <p>© <span id="yr"></span> Trading Monks. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
