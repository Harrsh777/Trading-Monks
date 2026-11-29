"use client";

import { Fragment } from "react";
import { Arrow, ContentContext, Eyebrow, useContent } from "../../landing-page";
import type { LandingContent } from "@/lib/content";
import { SiteShell } from "../service-pages";
import "../../page.css";
import "../services.css";
import "./ra-compliance.css";

type ComplaintRow = LandingContent["services"]["raCompliance"]["complaintTable"]["rows"][number];

/* Helper to render rich text with bold **text** and markdown [label](url) or raw URLs */
function FormattedText({ text }: { text: string }) {
  if (!text) return null;
  const lines = text.split("\n");

  return (
    <>
      {lines.map((line: string, lineIdx: number) => {
        // Match [label](url), raw URLs, and **bold**
        const tokenRegex = /(\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)]+|\*\*[^*]+\*\*)/g;
        const parts = line.split(tokenRegex);

        return (
          <Fragment key={lineIdx}>
            {lineIdx > 0 && <br />}
            {parts.map((part: string, partIdx: number) => {
              if (part.startsWith("[") && part.includes("](") && part.endsWith(")")) {
                const label = part.slice(1, part.indexOf("]("));
                const url = part.slice(part.indexOf("](") + 2, -1);
                return (
                  <a
                    key={partIdx}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sv-compliance-link"
                  >
                    {label} ↗
                  </a>
                );
              }
              if (part.startsWith("http://") || part.startsWith("https://")) {
                return (
                  <a
                    key={partIdx}
                    href={part}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sv-compliance-link"
                  >
                    {part} ↗
                  </a>
                );
              }
              if (part.startsWith("**") && part.endsWith("**")) {
                return <strong key={partIdx}>{part.slice(2, -2)}</strong>;
              }
              return part;
            })}
          </Fragment>
        );
      })}
    </>
  );
}

export function RaComplianceDetail({ content }: { content: LandingContent }) {
  return (
    <ContentContext.Provider value={content}>
      <RaComplianceDetailBody />
    </ContentContext.Provider>
  );
}

function RaComplianceDetailBody() {
  const { services, contact } = useContent();
  const compliance = services.raCompliance;
  const { charter, complaintTable } = compliance;

  return (
    <SiteShell current="/services/ra-compliance" variant="ra-compliance">
      {/* Hero Section */}
      <section className="sv-hero sv-charter-hero" aria-labelledby="sv-hero-title">
        <div className="sv-hero-grid" aria-hidden="true" />
        <div className="sv-hero-glow" aria-hidden="true" />
        
        {/* Compliance Seal SVG */}
        <svg className="sv-hero-art sv-art-seal" viewBox="0 0 400 400" aria-hidden="true">
          <circle data-draw pathLength="1" cx="200" cy="200" r="180" />
          <circle data-draw pathLength="1" cx="200" cy="200" r="150" className="sv-art-faint" />
          <circle cx="200" cy="200" r="118" className="sv-art-dashed" />
          <path data-draw pathLength="1" d="M200 110 L270 135 V200 C270 250 235 280 200 295 C165 280 130 250 130 200 V135 Z" />
          <path data-draw pathLength="1" d="M168 200 L192 224 L236 178" className="sv-art-strong" />
        </svg>

        <div className="tm-container sv-hero-inner">
          <div className="tm-mono sv-hero-eyebrow">
            <span aria-hidden="true" />
            <span className="sv-hero-eyebrow-text">{charter.eyebrow}</span>
          </div>
          <h1 id="sv-hero-title" className="sv-hero-title">
            <span className="sv-hero-line-text">{charter.title}</span>
            <span className="sv-hero-line-text sv-hero-gold">{charter.subtitle}</span>
          </h1>
          <p className="sv-hero-intro">
            SEBI mandated regulatory disclosures, transparent investor rights, grievance redressal framework, and monthly complaint reports for Research Analysts.
          </p>

          <div className="sv-charter-badge-row tm-reveal">
            <span className="sv-chip tm-mono">SEBI REG: {contact.registration}</span>
            <span className="sv-chip tm-mono">VALIDITY: {contact.validity}</span>
            <span className="sv-chip tm-mono">RAASB SUPERVISED</span>
          </div>

          {/* Quick jump navigation */}
          <nav className="sv-charter-quicknav sv-stagger" aria-label="Charter Sections">
            <a href="#vision" className="sv-quicknav-pill">Vision &amp; Mission</a>
            <a href="#business" className="sv-quicknav-pill">Business Transacted</a>
            <a href="#services" className="sv-quicknav-pill">Services Details</a>
            <a href="#disclosures" className="sv-quicknav-pill">Disclosures</a>
            <a href="#grievance" className="sv-quicknav-pill">Grievance Redressal</a>
            <a href="#rights" className="sv-quicknav-pill">Investor Rights</a>
            <a href="#responsibilities" className="sv-quicknav-pill">Do&apos;s &amp; Don&apos;ts</a>
            <a href="#complaints" className="sv-quicknav-pill is-highlighted">Complaint Data Table ↓</a>
          </nav>
        </div>
      </section>

      {/* 1. Vision & Mission Section */}
      <section id="vision" className="sv-section sv-charter-section">
        <div className="tm-container">
          <div className="tm-section-heading sv-heading tm-reveal">
            <Eyebrow>CORE PURPOSE</Eyebrow>
            <h2>Vision &amp; Mission</h2>
          </div>

          <div className="sv-charter-vm-grid sv-stagger">
            <div className="sv-charter-card sv-vm-card">
              <div className="sv-card-head">
                <span className="tm-mono tm-gold">01</span>
                <span className="sv-chip tm-mono">GUIDING LIGHT</span>
              </div>
              <h3 className="sv-vm-title">{charter.visionTitle}</h3>
              <p className="sv-vm-text"><FormattedText text={charter.vision} /></p>
            </div>

            <div className="sv-charter-card sv-vm-card is-gold-border">
              <div className="sv-card-head">
                <span className="tm-mono tm-gold">02</span>
                <span className="sv-chip tm-mono">COMMITMENT</span>
              </div>
              <h3 className="sv-vm-title">{charter.missionTitle}</h3>
              <p className="sv-vm-text"><FormattedText text={charter.mission} /></p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Details of business transacted */}
      <section id="business" className="sv-section sv-charter-section sv-charter-alt">
        <div className="tm-container">
          <div className="tm-section-heading sv-heading tm-reveal">
            <Eyebrow>RESEARCH GOVERNANCE</Eyebrow>
            <h2>{charter.businessDetailsTitle}</h2>
          </div>

          <div className="sv-charter-grid-list sv-stagger">
            {charter.businessDetails.map((detail: string, index: number) => (
              <div key={index} className="sv-charter-card sv-list-item-card">
                <span className="tm-mono tm-gold sv-card-num">{String(index + 1).padStart(2, "0")}</span>
                <p className="sv-list-text"><FormattedText text={detail} /></p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Details of services provided to investors */}
      <section id="services" className="sv-section sv-charter-section">
        <div className="tm-container">
          <div className="tm-section-heading sv-heading tm-reveal">
            <Eyebrow>CLIENT SERVICES</Eyebrow>
            <h2>{charter.servicesDetailsTitle}</h2>
          </div>

          <div className="sv-charter-step-grid sv-stagger">
            {charter.servicesDetails.map((serviceItem: string, index: number) => (
              <div key={index} className="sv-charter-card sv-step-card">
                <div className="sv-step-header">
                  <span className="sv-step-badge tm-mono">STAGE {index + 1}</span>
                  <span className="sv-step-check">✓</span>
                </div>
                <h3 className="sv-step-title"><FormattedText text={serviceItem} /></h3>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Disclosure to Clients */}
      <section id="disclosures" className="sv-section sv-charter-section sv-charter-alt">
        <div className="tm-container">
          <div className="tm-section-heading sv-heading tm-reveal">
            <Eyebrow>TRANSPARENCY &amp; ETHICS</Eyebrow>
            <h2>{charter.disclosuresTitle}</h2>
          </div>

          <div className="sv-charter-grid-list sv-stagger">
            {charter.disclosures.map((disc: string, index: number) => (
              <div key={index} className="sv-charter-card sv-disclosure-card">
                <div className="sv-disclosure-head">
                  <span className="tm-mono tm-gold">{String(index + 1).padStart(2, "0")}</span>
                  <span className="sv-disclosure-tag tm-mono">MANDATORY DISCLOSURE</span>
                </div>
                <p className="sv-disclosure-text"><FormattedText text={disc} /></p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Grievance Redressal Mechanism */}
      <section id="grievance" className="sv-section sv-charter-section">
        <div className="tm-container">
          <div className="tm-section-heading sv-heading tm-reveal">
            <Eyebrow>RESOLUTION PROCESS</Eyebrow>
            <h2>{charter.grievanceTitle}</h2>
          </div>

          {/* Level 1: RA Mode & SCORES */}
          <div className="sv-grievance-block tm-reveal">
            <h3 className="sv-grievance-level-title">{charter.grievanceWaysTitle}</h3>
            
            <div className="sv-grievance-cards sv-stagger">
              {/* RA Mode */}
              <div className="sv-charter-card sv-grievance-card">
                <div className="sv-grievance-badge tm-mono">STEP 1A · DIRECT RESOLUTION</div>
                <h4>{charter.grievanceRaModeTitle}</h4>
                <p><FormattedText text={charter.grievanceRaModeText} /></p>
                <div className="sv-grievance-meta">
                  <span className="tm-mono">CONTACT: {contact.email}</span>
                </div>
              </div>

              {/* SCORES / RAASB Mode */}
              <div className="sv-charter-card sv-grievance-card is-gold-border">
                <div className="sv-grievance-badge tm-mono">STEP 1B · SEBI SCORES / RAASB</div>
                <h4>{charter.grievanceScoresTitle}</h4>
                <div className="sv-grievance-scores-box">
                  <p className="sv-scores-portal"><FormattedText text={charter.grievanceScoresScores} /></p>
                  <p className="sv-scores-review"><FormattedText text={charter.grievanceScoresReview} /></p>
                  <p className="sv-scores-email tm-mono"><FormattedText text={charter.grievanceScoresEmail} /></p>
                </div>
              </div>
            </div>
          </div>

          {/* Level 2: SMARTODR & Physical Complaints */}
          <div className="sv-grievance-block sv-grievance-escalation tm-reveal">
            <h3 className="sv-grievance-level-title">{charter.grievanceSmartOdrTitle}</h3>

            <div className="sv-grievance-cards sv-stagger">
              {/* SMARTODR */}
              <div className="sv-charter-card sv-grievance-card">
                <div className="sv-grievance-badge tm-mono">STEP 2A · ONLINE ARBITRATION</div>
                <h4>Online Conciliation &amp; Arbitration</h4>
                <p><FormattedText text={charter.grievanceSmartOdrText} /></p>
              </div>

              {/* Physical Complaints */}
              <div className="sv-charter-card sv-grievance-card">
                <div className="sv-grievance-badge tm-mono">STEP 2B · PHYSICAL ESCALATION</div>
                <h4>{charter.grievancePhysicalTitle}</h4>
                <p className="sv-physical-address"><FormattedText text={charter.grievancePhysicalText} /></p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Rights of Investors */}
      <section id="rights" className="sv-section sv-charter-section sv-charter-alt">
        <div className="tm-container">
          <div className="tm-section-heading sv-heading tm-reveal">
            <Eyebrow>PROTECTION &amp; PRIVILEGES</Eyebrow>
            <h2>{charter.rightsTitle}</h2>
          </div>

          <div className="sv-charter-grid-list sv-stagger">
            {charter.rights.map((right: string, index: number) => (
              <div key={index} className="sv-charter-card sv-right-card">
                <div className="sv-right-head">
                  <span className="tm-mono tm-gold">RIGHT {String(index + 1).padStart(2, "0")}</span>
                  <span className="sv-right-icon">🛡️</span>
                </div>
                <p className="sv-right-text"><FormattedText text={right} /></p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Expectations from the investors (Responsibilities) */}
      <section id="responsibilities" className="sv-section sv-charter-section">
        <div className="tm-container">
          <div className="tm-section-heading sv-heading tm-reveal">
            <Eyebrow>INVESTOR RESPONSIBILITIES</Eyebrow>
            <h2>{charter.responsibilitiesTitle}</h2>
          </div>

          <div className="sv-dos-donts-grid">
            {/* Do's Column */}
            <div className="sv-charter-card sv-dos-card tm-reveal">
              <div className="sv-dos-head">
                <span className="sv-dos-badge">✓ {charter.dosTitle}</span>
                <span className="tm-mono tm-muted">{charter.dos.length} GUIDELINES</span>
              </div>
              <ul className="sv-dos-list">
                {charter.dos.map((item: string, index: number) => (
                  <li key={index} className="sv-do-item">
                    <span className="sv-do-icon">✓</span>
                    <span className="sv-do-text"><FormattedText text={item} /></span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Don'ts Column */}
            <div className="sv-charter-card sv-donts-card tm-reveal">
              <div className="sv-donts-head">
                <span className="sv-donts-badge">✕ {charter.dontsTitle}</span>
                <span className="tm-mono tm-muted">{charter.donts.length} CAUTIONS</span>
              </div>
              <ul className="sv-donts-list">
                {charter.donts.map((item: string, index: number) => (
                  <li key={index} className="sv-dont-item">
                    <span className="sv-dont-icon">✕</span>
                    <span className="sv-dont-text"><FormattedText text={item} /></span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Complaint Data to be displayed by RAs (TABLE) */}
      <section id="complaints" className="sv-section sv-charter-section sv-complaint-section">
        <div className="tm-container">
          <div className="tm-section-heading sv-heading tm-reveal">
            <Eyebrow>MONTHLY REGULATORY COMPLIANCE</Eyebrow>
            <h2>{complaintTable.title}</h2>
            {complaintTable.subtitle && (
              <p className="sv-table-subtitle tm-mono tm-gold">{complaintTable.subtitle}</p>
            )}
          </div>

          {/* Table Container */}
          <div className="sv-table-wrap tm-reveal">
            <table className="sv-complaint-table">
              <thead>
                <tr>
                  {complaintTable.headers.map((header: string, idx: number) => (
                    <th key={idx} scope="col" className={idx >= 2 ? "is-numeric" : ""}>
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {complaintTable.rows.map((row: ComplaintRow, rowIdx: number) => {
                  const isTotal =
                    row.receivedFrom.toLowerCase().includes("total") ||
                    row.receivedFrom.toLowerCase().includes("grand");
                  return (
                    <tr key={rowIdx} className={isTotal ? "is-total-row" : ""}>
                      <td className="tm-mono">{row.srNo}</td>
                      <td className="sv-received-from">
                        <strong>{row.receivedFrom}</strong>
                      </td>
                      <td className="is-numeric tm-mono">{row.pendingLastMonth}</td>
                      <td className="is-numeric tm-mono">{row.received}</td>
                      <td className="is-numeric tm-mono">{row.resolved}</td>
                      <td className="is-numeric tm-mono">{row.totalPending}</td>
                      <td className="is-numeric tm-mono">{row.pendingOver3Months}</td>
                      <td className="is-numeric tm-mono">{row.avgResolutionTime}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Footnotes */}
          {complaintTable.notes.length > 0 && (
            <div className="sv-table-notes tm-reveal">
              {complaintTable.notes.map((note: string, idx: number) => (
                <p key={idx} className="sv-table-note tm-mono">
                  <FormattedText text={note} />
                </p>
              ))}
            </div>
          )}

          {/* Standards / points displayed with complaints */}
          {complaintTable.regulatoryStandards.length > 0 && (
            <div className="sv-regulatory-standards tm-reveal">
              <h3 className="sv-standards-title">{complaintTable.regulatoryStandardsTitle}</h3>
              <div className="sv-standards-grid sv-stagger">
                {complaintTable.regulatoryStandards.map((std: string, idx: number) => (
                  <div key={idx} className="sv-standard-item">
                    <span className="tm-mono tm-gold">{String(idx + 1).padStart(2, "0")}</span>
                    <p><FormattedText text={std} /></p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Next Service Link */}
      <section className="sv-section sv-closing">
        <div className="tm-container">
          <a href="/services/equity-swing-trading" className="sv-next tm-reveal">
            <span className="tm-mono tm-muted">EXPLORE SERVICES</span>
            <strong>Equity Swing Trading Research</strong>
            <Arrow />
          </a>
        </div>
      </section>
    </SiteShell>
  );
}
