"use client";

import { ContentContext } from "../landing-page";
import type { LandingContent } from "@/lib/content";
import { SiteShell } from "../services/service-pages";
import { LEGAL_DOCS, UPDATED, type LegalKey } from "./legal-docs";
import "../page.css";
import "../services/services.css";
import "./legal.css";

export function LegalPage({ content, doc }: { content: LandingContent; doc: LegalKey }) {
  const d = LEGAL_DOCS[doc];
  return (
    <ContentContext.Provider value={content}>
      <SiteShell current={`/${doc}`} variant="legal">
        <section className="lg-hero">
          <div className="tm-container lg-container">
            <p className="tm-mono tm-gold">LEGAL</p>
            <h1>{d.title}</h1>
            <p className="lg-intro">{d.intro}</p>
            <p className="tm-mono tm-muted">Last updated: {UPDATED}</p>
          </div>
        </section>
        <section className="lg-body">
          <div className="tm-container lg-container">
            {d.sections(content).map((s, i) => (
              <article key={i} className="lg-section">
                <h2>{s.title}</h2>
                {s.body}
              </article>
            ))}
          </div>
        </section>
      </SiteShell>
    </ContentContext.Provider>
  );
}
