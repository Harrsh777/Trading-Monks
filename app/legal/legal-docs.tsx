import type { ReactNode } from "react";
import type { LandingContent } from "@/lib/content";

export type LegalKey = "privacy" | "terms" | "disclosures";

type Section = { title: string; body: ReactNode };
type Doc = { title: string; intro: string; sections: (c: LandingContent) => Section[] };

export const UPDATED = "2 December 2026";

const link = (href: string, label: string) => <a href={href}>{label}</a>;

export const LEGAL_DOCS: Record<LegalKey, Doc> = {
  privacy: {
    title: "Privacy Policy",
    intro: "How Trading Monks collects, uses and protects the information you share with us.",
    sections: (c) => [
      {
        title: "1. Who we are",
        body: (
          <p>
            Trading Monks is operated by {c.contact.name}, a SEBI Registered Research Analyst (Reg. No. {c.contact.registration}),
            based at {c.contact.address}. This policy applies to this website and to any enquiry you make through it.
          </p>
        ),
      },
      {
        title: "2. Information we collect",
        body: (
          <ul>
            <li>Details you submit through our contact form, such as your name, email address, phone number and message.</li>
            <li>Information you share when you email or call us, or when you subscribe to a service.</li>
            <li>Basic technical data such as browser type, device and pages visited, collected through standard server logs.</li>
          </ul>
        ),
      },
      {
        title: "3. How we use it",
        body: (
          <ul>
            <li>To respond to your enquiries and provide the services you request.</li>
            <li>To meet our record-keeping and KYC obligations under the SEBI (Research Analysts) Regulations, 2014.</li>
            <li>To improve this website and keep it secure.</li>
          </ul>
        ),
      },
      {
        title: "4. Sharing",
        body: (
          <p>
            We do not sell your personal information. We share it only with service providers who help us run the website and
            deliver our services (for example payment and email providers), and with regulators or authorities when the law requires it.
          </p>
        ),
      },
      {
        title: "5. Retention and security",
        body: (
          <p>
            We keep your information only for as long as needed for the purposes above or as required by regulation, and we use
            reasonable technical and organisational measures to protect it. No online transmission is completely secure.
          </p>
        ),
      },
      {
        title: "6. Your choices",
        body: (
          <p>
            You may ask to access, correct or delete your personal information by writing to {link(`mailto:${c.contact.email}`, c.contact.email)}.
            We will respond within a reasonable time, subject to any record-keeping we are legally required to maintain.
          </p>
        ),
      },
      {
        title: "7. Cookies",
        body: <p>This website uses only essential cookies and local storage needed for it to function. We do not run third-party advertising trackers.</p>,
      },
      {
        title: "8. Changes and contact",
        body: (
          <p>
            We may update this policy from time to time; the date above shows the latest revision. Questions can be sent to{" "}
            {link(`mailto:${c.contact.email}`, c.contact.email)} or +91 {c.contact.phone}.
          </p>
        ),
      },
    ],
  },
  terms: {
    title: "Terms & Conditions",
    intro: "The terms that govern your use of this website and our research services.",
    sections: (c) => [
      {
        title: "1. Acceptance",
        body: <p>By using this website or subscribing to any service you agree to these terms. If you do not agree, please do not use the site.</p>,
      },
      {
        title: "2. Nature of services",
        body: (
          <p>
            {c.contact.name} is a SEBI Registered Research Analyst (Reg. No. {c.contact.registration}). Research is provided for
            information and education. It is not an offer to buy or sell securities, and it is not personalised investment advice
            unless expressly agreed in writing.
          </p>
        ),
      },
      {
        title: "3. No guarantee of returns",
        body: <p>Investments in the securities market are subject to market risks. We do not guarantee profits or assure returns, and past performance does not indicate future results.</p>,
      },
      {
        title: "4. Your responsibilities",
        body: (
          <ul>
            <li>Provide accurate information when you register or contact us.</li>
            <li>Make your own investment decisions and take responsibility for them.</li>
            <li>Keep any account credentials or research material confidential and do not redistribute paid research.</li>
          </ul>
        ),
      },
      {
        title: "5. Fees and refunds",
        body: <p>Fees are stated on each service page at the time of subscription. Refunds, if any, follow the terms stated at purchase and applicable SEBI guidelines.</p>,
      },
      {
        title: "6. Intellectual property",
        body: <p>All content on this website, including research, text, charts, logos and design, belongs to Trading Monks and may not be copied or republished without written permission.</p>,
      },
      {
        title: "7. Limitation of liability",
        body: <p>To the fullest extent permitted by law, Trading Monks is not liable for any loss arising from your use of this website or reliance on its content.</p>,
      },
      {
        title: "8. Grievances and governing law",
        body: (
          <p>
            Complaints can be sent to {link(`mailto:${c.contact.email}`, c.contact.email)}. You may also raise them on the SEBI SCORES
            portal ({link("https://scores.sebi.gov.in", "scores.sebi.gov.in")}). These terms are governed by the laws of India, with courts in New Delhi having jurisdiction.
          </p>
        ),
      },
    ],
  },
  disclosures: {
    title: "Regulatory & Risk Disclosures",
    intro: "Our registration details and the risks you should understand before acting on any research.",
    sections: (c) => [
      {
        title: "Registration",
        body: (
          <ul>
            <li>Name: {c.contact.name}</li>
            <li>SEBI Research Analyst Registration No.: {c.contact.registration}</li>
            <li>Validity: {c.contact.validity}</li>
            <li>Address: {c.contact.address}</li>
            <li>Email: {link(`mailto:${c.contact.email}`, c.contact.email)} · Phone: +91 {c.contact.phone}</li>
          </ul>
        ),
      },
      {
        title: "Risk statement",
        body: <p>{c.footer.risk}</p>,
      },
      {
        title: "General disclosures",
        body: (
          <ul>
            <li>Research is provided for information only and does not consider your individual objectives, financial situation or risk appetite.</li>
            <li>Trading in equities, futures and options carries substantial risk, and you can lose more than your initial capital, particularly when selling options.</li>
            <li>Back-tested or illustrative figures are simulations and do not represent actual trading results.</li>
            <li>Do not pay any amount to a person claiming to guarantee returns on behalf of Trading Monks.</li>
          </ul>
        ),
      },
      {
        title: "Investor grievance",
        body: (
          <p>
            Write to us first at {link(`mailto:${c.contact.email}`, c.contact.email)}. If unresolved, you may file a complaint on{" "}
            {link("https://scores.sebi.gov.in", "SEBI SCORES")} or use the Online Dispute Resolution portal at{" "}
            {link("https://smartodr.in", "smartodr.in")}. See also our {link("/services/ra-compliance", "RA compliance page")} for complaint data.
          </p>
        ),
      },
    ],
  },
};

