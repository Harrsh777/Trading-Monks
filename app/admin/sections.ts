/*
 * Describes how each part of content/landing.json appears in the admin
 * dashboard. Paths point into LandingContent; adding a field to the JSON
 * only needs a matching entry here to become editable.
 */

export type Field = {
  key: string;
  label: string;
  type?: "text" | "textarea" | "number" | "boolean" | "url" | "image";
  hint?: string;
};

export type Block =
  | { kind: "fields"; path: string; title?: string; fields: Field[] }
  | {
      kind: "list";
      path: string;
      title: string;
      itemName: string;
      /* Field shown as the item's heading in the collapsed list */
      summaryKey?: string;
      /* Omit for lists of plain strings */
      fields?: Field[];
      newItem: unknown;
      fixed?: boolean;
      hint?: string;
    };

export type Section = {
  id: string;
  title: string;
  description: string;
  blocks: Block[];
  /* Sidebar heading this section is listed under */
  group?: string;
  /* Public page this section edits, linked from the admin top bar */
  url?: string;
};

const BOLD_HINT = "Wrap words in **double asterisks** to make them bold.";

export const SECTIONS: Section[] = [
  {
    id: "general",
    title: "General & contact",
    description: "Business details reused across the hero, credentials, contact and footer, plus search engine text.",
    blocks: [
      {
        kind: "fields",
        path: "contact",
        title: "Contact & registration",
        fields: [
          { key: "name", label: "Analyst name" },
          { key: "registration", label: "SEBI registration number" },
          { key: "validity", label: "Registration validity" },
          { key: "email", label: "Email" },
          { key: "phone", label: "Phone (without +91)" },
          { key: "address", label: "Address", type: "textarea" },
        ],
      },
      {
        kind: "fields",
        path: "seo",
        title: "Search engines (browser tab & Google)",
        fields: [
          { key: "title", label: "Page title" },
          { key: "description", label: "Meta description", type: "textarea" },
        ],
      },
    ],
  },
  {
    id: "nav",
    title: "Navigation",
    description: "Header menu links.",
    blocks: [
      {
        kind: "fields",
        path: "nav",
        fields: [
          { key: "moreLabel", label: "\"More\" dropdown label" },
          { key: "connectLabel", label: "Header button label" },
        ],
      },
      {
        kind: "list",
        path: "nav.primary",
        title: "Main links",
        itemName: "link",
        summaryKey: "label",
        fields: [
          { key: "label", label: "Label" },
          { key: "href", label: "Link target", hint: "A section such as #contact, or a full URL." },
          {
            key: "inquiry",
            label: "Preselect inquiry type",
            hint: "Optional. When the link points to #contact, this inquiry type is selected in the form.",
          },
        ],
        newItem: { label: "New link", href: "#contact", inquiry: "" },
      },
      {
        kind: "list",
        path: "nav.more",
        title: "\"More\" dropdown links",
        itemName: "link",
        summaryKey: "label",
        fields: [
          { key: "label", label: "Label" },
          { key: "href", label: "Link target" },
        ],
        newItem: { label: "New link", href: "#top" },
      },
    ],
  },
  {
    id: "hero",
    title: "01 · Hero",
    description: "The first screen visitors see.",
    blocks: [
      {
        kind: "fields",
        path: "hero",
        fields: [
          { key: "topLine", label: "Top line (registration number is added after it)" },
          { key: "titleLine1", label: "Headline — line 1" },
          { key: "titleLine2", label: "Headline — line 2" },
          { key: "titleHighlight", label: "Headline — gold line" },
          { key: "support", label: "Supporting paragraph", type: "textarea" },
          { key: "primaryButton", label: "Primary button" },
          { key: "secondaryButton", label: "Secondary button" },
          { key: "tickerLabel", label: "Ticker label" },
        ],
      },
      {
        kind: "list",
        path: "hero.ticker",
        title: "Ticker items",
        itemName: "ticker item",
        summaryKey: "name",
        fields: [
          { key: "name", label: "Name" },
          { key: "value", label: "Value" },
          { key: "change", label: "Change" },
          { key: "up", label: "Show as positive (green)", type: "boolean" },
        ],
        newItem: { name: "NEW INDEX", value: "0.00", change: "+0.00%", up: true },
      },
    ],
  },
  {
    id: "market",
    title: "02 · The market",
    description: "Intro section with the candlestick chart.",
    blocks: [
      {
        kind: "fields",
        path: "market",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Heading" },
          { key: "titleHighlight", label: "Heading — gold line" },
          { key: "intro", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
          { key: "badge", label: "Chart badge" },
        ],
      },
      {
        kind: "list",
        path: "market.concepts",
        title: "Concepts",
        itemName: "concept",
        summaryKey: "name",
        fixed: true,
        hint: "These three are pinned to points on the chart, so they can be edited but not added or removed.",
        fields: [
          { key: "index", label: "Number" },
          { key: "name", label: "Title" },
          { key: "text", label: "Text", type: "textarea" },
        ],
        newItem: null,
      },
    ],
  },
  {
    id: "philosophy",
    title: "03 · Philosophy",
    description: "The ivory \"Discipline over Impulse\" section.",
    blocks: [
      {
        kind: "fields",
        path: "philosophy",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "tagline", label: "Tagline (top right)" },
          { key: "titleWord1", label: "Heading — word 1" },
          { key: "titleWord2", label: "Heading — small word" },
          { key: "titleWord3", label: "Heading — word 3" },
          { key: "copy", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
        ],
      },
      {
        kind: "list",
        path: "philosophy.principles",
        title: "Principle cards",
        itemName: "principle",
        summaryKey: "title",
        fixed: true,
        hint: "Each card has its own icon, so there are always three.",
        fields: [
          { key: "number", label: "Number" },
          { key: "tag", label: "Tag" },
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea" },
        ],
        newItem: null,
      },
    ],
  },
  {
    id: "strategy",
    title: "04 · Strategy",
    description: "The five-stage scroll animation.",
    blocks: [
      {
        kind: "fields",
        path: "strategy",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Heading" },
          { key: "titleHighlight", label: "Heading — gold line" },
          { key: "intro", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
          { key: "scrollCue", label: "Scroll cue" },
          { key: "panelTicker", label: "Chart panel ticker" },
          { key: "panelBadge", label: "Chart panel badge" },
          { key: "finePrint", label: "Fine print", type: "textarea", hint: BOLD_HINT },
        ],
      },
      {
        kind: "list",
        path: "strategy.stages",
        title: "Stages",
        itemName: "stage",
        summaryKey: "name",
        fixed: true,
        hint: "The scroll animation is choreographed around exactly five stages.",
        fields: [
          { key: "number", label: "Number" },
          { key: "name", label: "Name" },
          { key: "title", label: "Heading" },
          { key: "text", label: "Text", type: "textarea" },
          { key: "label", label: "Small label" },
          { key: "signal", label: "Chart status text" },
        ],
        newItem: null,
      },
    ],
  },
  {
    id: "governance",
    title: "05 · Credentials",
    description: "Governance seal, registration dossier, research framework and disclosures.",
    blocks: [
      {
        kind: "fields",
        path: "governance",
        title: "Heading",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "chip", label: "Chip (registration number is added after it)" },
          { key: "titleLine1", label: "Heading — line 1" },
          { key: "titleLine2", label: "Heading — line 2" },
          { key: "titleHighlight", label: "Heading — gold line" },
          { key: "copy", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
          { key: "verifyLink", label: "Verify link text" },
          { key: "verifyUrl", label: "Verify link URL", type: "url" },
          { key: "sealValidText", label: "Seal — validity text" },
          { key: "sealLocation", label: "Seal — location text" },
        ],
      },
      {
        kind: "list",
        path: "governance.stats",
        title: "Statistics",
        itemName: "statistic",
        summaryKey: "title",
        fixed: true,
        hint: "Each number is animated alongside a ring of the seal, so there are always three.",
        fields: [
          { key: "value", label: "Number", type: "number" },
          { key: "suffix", label: "Suffix (e.g. +)" },
          { key: "tag", label: "Tag" },
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea" },
        ],
        newItem: null,
      },
      {
        kind: "fields",
        path: "governance",
        title: "Registration dossier",
        fields: [
          { key: "certEyebrow", label: "Eyebrow" },
          { key: "certTitle", label: "Title" },
          { key: "certStatus", label: "Status chip" },
          { key: "registrationCategory", label: "Registration category" },
          { key: "sebiHeadOffice", label: "SEBI head office", type: "textarea" },
          { key: "certFootnote", label: "Footnote" },
          { key: "certButton", label: "Button" },
        ],
      },
      {
        kind: "fields",
        path: "governance",
        title: "Research framework",
        fields: [
          { key: "capabilitiesEyebrow", label: "Eyebrow" },
          { key: "capabilitiesTitle", label: "Title" },
        ],
      },
      {
        kind: "list",
        path: "governance.lenses",
        title: "Research lenses",
        itemName: "lens",
        summaryKey: "title",
        fixed: true,
        hint: "The three lenses are drawn into the seal.",
        fields: [
          { key: "name", label: "Seal label" },
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea" },
        ],
        newItem: null,
      },
      {
        kind: "fields",
        path: "governance",
        title: "Disclosures",
        fields: [
          { key: "disclosuresEyebrow", label: "Eyebrow" },
          { key: "disclosuresTitle", label: "Title" },
        ],
      },
      {
        kind: "list",
        path: "governance.disclosures",
        title: "Disclosure items",
        itemName: "disclosure",
        summaryKey: "title",
        fields: [
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea", hint: BOLD_HINT },
        ],
        newItem: { title: "New disclosure", text: "" },
      },
    ],
  },
  {
    id: "testimonials",
    title: "Testimonials",
    description: "The scrolling testimonial cards.",
    blocks: [
      {
        kind: "fields",
        path: "testimonials",
        fields: [
          { key: "title", label: "Heading" },
          { key: "description", label: "Description", type: "textarea" },
        ],
      },
      {
        kind: "list",
        path: "testimonials.items",
        title: "Testimonials",
        itemName: "testimonial",
        summaryKey: "name",
        fields: [
          { key: "name", label: "Name" },
          { key: "handle", label: "Role · City" },
          { key: "avatar", label: "Photo URL", type: "image", hint: "Optional. A link to a square image." },
          { key: "text", label: "Testimonial", type: "textarea" },
        ],
        newItem: { name: "New client", handle: "Role · City", avatar: "", text: "" },
      },
    ],
  },
  {
    id: "contact",
    title: "06 · Contact",
    description: "The contact section and form.",
    blocks: [
      {
        kind: "fields",
        path: "contactSection",
        title: "Left column",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Heading" },
          { key: "titleHighlight", label: "Heading — gold line" },
          { key: "description", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
          { key: "ctaButton", label: "Button" },
          { key: "emailLabel", label: "Email label" },
          { key: "phoneLabel", label: "Phone label" },
          { key: "addressLabel", label: "Address label" },
        ],
      },
      {
        kind: "fields",
        path: "contactSection",
        title: "Form",
        fields: [
          { key: "formEyebrow", label: "Eyebrow" },
          { key: "formTitle", label: "Title" },
          { key: "submitLabel", label: "Submit button" },
          { key: "formMicro", label: "Note under the form" },
          { key: "successTitle", label: "Success — title" },
          { key: "successText", label: "Success — message", type: "textarea" },
          { key: "successButton", label: "Success — button" },
        ],
      },
      {
        kind: "list",
        path: "contactSection.inquiryTypes",
        title: "Inquiry types (dropdown options)",
        itemName: "option",
        newItem: "New inquiry type",
        hint: "The first option is selected by default.",
      },
    ],
  },
  {
    id: "footer",
    title: "07 · Footer",
    description: "Footer links, statement and risk notice.",
    blocks: [
      {
        kind: "fields",
        path: "footer",
        fields: [
          { key: "location", label: "Location" },
          { key: "linkedinUrl", label: "LinkedIn URL", type: "url" },
          { key: "statementTitle", label: "Statement title" },
          { key: "statement", label: "Statement" },
          { key: "copyright", label: "Copyright (year is added before it)" },
          { key: "risk", label: "Risk notice", type: "textarea", hint: BOLD_HINT },
        ],
      },
      {
        kind: "list",
        path: "footer.siteLinks",
        title: "Site links",
        itemName: "link",
        summaryKey: "label",
        fields: [
          { key: "label", label: "Label" },
          { key: "href", label: "Link target" },
        ],
        newItem: { label: "New link", href: "#top" },
      },
      {
        kind: "list",
        path: "footer.legalLinks",
        title: "Legal links",
        itemName: "link",
        summaryKey: "label",
        fields: [
          { key: "label", label: "Label" },
          { key: "href", label: "Link target" },
        ],
        newItem: { label: "New link", href: "/" },
      },
    ],
  },
];

/* ---- Dark 50 Bands ------------------------------------------------------ */

const HEAD_FIELDS: Field[] = [
  { key: "eyebrow", label: "Eyebrow" },
  { key: "title", label: "Heading" },
  { key: "titleHighlight", label: "Heading — gold italic line" },
  { key: "intro", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
];

function dark50Section(): Section {
  const p = "dark50";
  return {
    id: "dark50",
    group: "Pages",
    title: "Dark 50 Bands",
    description:
      "Everything on /dark-50-bands. The live chart, signal panel and walkthrough narration are generated by the algorithm and are not edited here.",
    url: "/dark-50-bands",
    blocks: [
      {
        kind: "fields",
        path: p,
        title: "Search engines",
        fields: [
          { key: "seoTitle", label: "Page title" },
          { key: "seoDescription", label: "Meta description", type: "textarea" },
        ],
      },
      {
        kind: "fields",
        path: `${p}.nav`,
        title: "Page header",
        fields: [
          { key: "badge", label: "Badge next to the button", hint: "Leave empty to hide it." },
          { key: "button", label: "Button label (jumps to the closing section)" },
        ],
      },
      {
        kind: "list",
        path: `${p}.nav.links`,
        title: "Page header links",
        itemName: "link",
        summaryKey: "label",
        fields: [
          { key: "label", label: "Label" },
          { key: "href", label: "Link target", hint: "#method, #why or #results, or a full URL." },
        ],
        newItem: { label: "New link", href: "#method" },
      },
      {
        kind: "fields",
        path: `${p}.hero`,
        title: "Hero",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Headline" },
          { key: "titleHighlight", label: "Headline — gold italic word" },
          { key: "intro", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
          { key: "note", label: "Note under the chart", type: "textarea" },
        ],
      },
      {
        kind: "fields",
        path: `${p}.method`,
        title: "01 · How the Band works — heading",
        fields: [
          ...HEAD_FIELDS,
          { key: "walkthroughTitle", label: "Walkthrough card title" },
          { key: "rulesTitle", label: "Rulebook title" },
          { key: "rulesNote", label: "Rulebook fine print", type: "textarea" },
        ],
      },
      {
        kind: "list",
        path: `${p}.method.steps`,
        title: "Steps (each one has its own animated chart)",
        itemName: "step",
        summaryKey: "title",
        fixed: true,
        fields: [
          { key: "label", label: "Label", hint: "e.g. Step 01" },
          { key: "tag", label: "Tag (right side)" },
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea", hint: "Wrap words in **double asterisks** to show them in gold." },
        ],
        newItem: { label: "", tag: "", title: "", text: "" },
      },
      {
        kind: "list",
        path: `${p}.method.rules`,
        title: "Rulebook (highlighted in order as the walkthrough plays)",
        itemName: "rule",
        summaryKey: "title",
        fixed: true,
        fields: [
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea" },
        ],
        newItem: { title: "", text: "" },
      },
      {
        kind: "fields",
        path: `${p}.why`,
        title: "02 · Why Trading Monks — heading",
        fields: HEAD_FIELDS,
      },
      {
        kind: "list",
        path: `${p}.why.cards`,
        title: "Cards (each has a fixed icon)",
        itemName: "card",
        summaryKey: "title",
        fixed: true,
        fields: [
          { key: "tag", label: "Tag" },
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea" },
        ],
        newItem: { tag: "", title: "", text: "" },
      },
      {
        kind: "fields",
        path: `${p}.results`,
        title: "03 · Results",
        fields: [
          ...HEAD_FIELDS,
          { key: "chartTitle", label: "Chart title" },
          { key: "chartSubtitle", label: "Chart subtitle" },
          { key: "rerunButton", label: "Re-run button" },
          { key: "disclaimerTitle", label: "Disclaimer — bold first sentence" },
          { key: "disclaimer", label: "Disclaimer — rest", type: "textarea" },
        ],
      },
      {
        kind: "list",
        path: `${p}.results.stats`,
        title: "Statistics labels (the numbers are calculated live)",
        itemName: "statistic",
        summaryKey: "label",
        fixed: true,
        fields: [
          { key: "label", label: "Label" },
          { key: "sub", label: "Small text below" },
        ],
        newItem: { label: "", sub: "" },
      },
      {
        kind: "list",
        path: `${p}.results.notes`,
        title: "Notes under the results",
        itemName: "note",
        summaryKey: "title",
        fields: [
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea" },
        ],
        newItem: { title: "New note", text: "" },
      },
      {
        kind: "fields",
        path: `${p}.closing`,
        title: "Closing section",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Heading" },
          { key: "titleHighlight", label: "Heading — gold italic line" },
          { key: "text", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
          { key: "primaryButton", label: "Gold button" },
          { key: "primaryLink", label: "Gold button link", hint: "e.g. /#contact for the contact form." },
          { key: "secondaryButton", label: "Second button (jumps back to the method)" },
        ],
      },
      {
        kind: "fields",
        path: `${p}.footer`,
        title: "Footer",
        fields: [
          { key: "credentials", label: "Credentials line", hint: "The SEBI registration number is added below it." },
          { key: "membership", label: "Membership line", hint: "Leave empty to hide it." },
        ],
      },
      {
        kind: "list",
        path: `${p}.footer.disclaimers`,
        title: "Footer disclaimers",
        itemName: "paragraph",
        newItem: "New disclaimer paragraph",
      },
    ],
  };
}

/* ---- Service pages ------------------------------------------------------ */

const TRADING_PAGES = [
  { key: "swingTrading", title: "Equity Swing Trading", url: "/services/equity-swing-trading" },
  { key: "optionSelling", title: "Option Selling", url: "/services/option-selling" },
  { key: "optionBuying", title: "Option Buying", url: "/services/option-buying" },
] as const;

function raComplianceSection(): Section {
  const p = "services.raCompliance";
  return {
    id: "service-raCompliance",
    group: "Service pages",
    title: "RA Compliance",
    description: "SEBI Investor Charter, grievance redressal, rights & responsibilities, and monthly complaint data table.",
    url: "/services/ra-compliance",
    blocks: [
      {
        kind: "fields",
        path: p,
        title: "Card, menu & search engines",
        fields: [
          { key: "navLabel", label: "Menu & card label" },
          { key: "cardTag", label: "Card tag" },
          { key: "summary", label: "Card summary", type: "textarea" },
          { key: "seoTitle", label: "Page title" },
          { key: "seoDescription", label: "Meta description", type: "textarea" },
        ],
      },
      {
        kind: "fields",
        path: `${p}.charter`,
        title: "Investor Charter — Header & Vision/Mission",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Title" },
          { key: "subtitle", label: "Subtitle" },
          { key: "visionTitle", label: "Vision heading" },
          { key: "vision", label: "Vision statement", type: "textarea" },
          { key: "missionTitle", label: "Mission heading" },
          { key: "mission", label: "Mission statement", type: "textarea" },
        ],
      },
      {
        kind: "fields",
        path: `${p}.charter`,
        title: "Details of business transacted — heading",
        fields: [{ key: "businessDetailsTitle", label: "Section title" }],
      },
      {
        kind: "list",
        path: `${p}.charter.businessDetails`,
        title: "Details of business transacted",
        itemName: "item",
        newItem: "New business transacted detail",
      },
      {
        kind: "fields",
        path: `${p}.charter`,
        title: "Services provided — heading",
        fields: [{ key: "servicesDetailsTitle", label: "Section title" }],
      },
      {
        kind: "list",
        path: `${p}.charter.servicesDetails`,
        title: "Details of services provided to investors",
        itemName: "service",
        newItem: "New service item",
      },
      {
        kind: "fields",
        path: `${p}.charter`,
        title: "Disclosures to clients — heading",
        fields: [{ key: "disclosuresTitle", label: "Section title" }],
      },
      {
        kind: "list",
        path: `${p}.charter.disclosures`,
        title: "Disclosures to clients",
        itemName: "disclosure",
        newItem: "New disclosure point",
      },
      {
        kind: "fields",
        path: `${p}.charter`,
        title: "Grievance redressal mechanism",
        fields: [
          { key: "grievanceTitle", label: "Section title" },
          { key: "grievanceWaysTitle", label: "Way 1 heading" },
          { key: "grievanceRaModeTitle", label: "RA mode heading" },
          { key: "grievanceRaModeText", label: "RA mode text", type: "textarea" },
          { key: "grievanceScoresTitle", label: "SCORES / RAASB heading" },
          { key: "grievanceScoresScores", label: "SCORES platform info", type: "textarea" },
          { key: "grievanceScoresReview", label: "Two level review details", type: "textarea" },
          { key: "grievanceScoresEmail", label: "RAASB email text" },
          { key: "grievanceSmartOdrTitle", label: "Way 2 / SMARTODR heading" },
          { key: "grievanceSmartOdrText", label: "SMARTODR platform details", type: "textarea" },
          { key: "grievancePhysicalTitle", label: "Physical complaints heading" },
          { key: "grievancePhysicalText", label: "SEBI Bhavan physical address", type: "textarea" },
        ],
      },
      {
        kind: "fields",
        path: `${p}.charter`,
        title: "Rights of investors — heading",
        fields: [{ key: "rightsTitle", label: "Section title" }],
      },
      {
        kind: "list",
        path: `${p}.charter.rights`,
        title: "Rights of investors",
        itemName: "right",
        newItem: "New investor right",
      },
      {
        kind: "fields",
        path: `${p}.charter`,
        title: "Responsibilities of investors — headings",
        fields: [
          { key: "responsibilitiesTitle", label: "Section title" },
          { key: "dosTitle", label: "Do's heading" },
          { key: "dontsTitle", label: "Dont's heading" },
        ],
      },
      {
        kind: "list",
        path: `${p}.charter.dos`,
        title: "Do's for investors",
        itemName: "do item",
        newItem: "New Do instruction",
      },
      {
        kind: "list",
        path: `${p}.charter.donts`,
        title: "Dont's for investors",
        itemName: "don't item",
        newItem: "New Don't instruction",
      },
      {
        kind: "fields",
        path: `${p}.complaintTable`,
        title: "Complaint data table — settings",
        fields: [
          { key: "title", label: "Table title" },
          { key: "subtitle", label: "Table period / month subtitle" },
        ],
      },
      {
        kind: "list",
        path: `${p}.complaintTable.rows`,
        title: "Complaint table rows",
        itemName: "row",
        summaryKey: "receivedFrom",
        fields: [
          { key: "srNo", label: "Sr. No" },
          { key: "receivedFrom", label: "Received From" },
          { key: "pendingLastMonth", label: "Pending at end of last month" },
          { key: "received", label: "Received" },
          { key: "resolved", label: "Resolved*" },
          { key: "totalPending", label: "Total Pending" },
          { key: "pendingOver3Months", label: "Pending complaints > 3 months" },
          { key: "avgResolutionTime", label: "Average Resolution time^ (in days)" },
        ],
        newItem: {
          srNo: "1",
          receivedFrom: "New source",
          pendingLastMonth: "0",
          received: "0",
          resolved: "0",
          totalPending: "0",
          pendingOver3Months: "0",
          avgResolutionTime: "0",
        },
      },
      {
        kind: "list",
        path: `${p}.complaintTable.notes`,
        title: "Complaint table footnotes",
        itemName: "note",
        newItem: "New footnote",
      },
      {
        kind: "fields",
        path: `${p}.complaintTable`,
        title: "Compliance standards — heading",
        fields: [{ key: "regulatoryStandardsTitle", label: "Section title" }],
      },
      {
        kind: "list",
        path: `${p}.complaintTable.regulatoryStandards`,
        title: "Compliance standards / business transacted",
        itemName: "point",
        newItem: "New compliance standard",
      },
    ],
  };
}

function serviceSection({ key, title, url }: (typeof TRADING_PAGES)[number]): Section {
  const p = `services.${key}`;
  return {
    id: `service-${key}`,
    group: "Service pages",
    title,
    description: `Everything on ${url}: hero, features, process, pricing plans and FAQ.`,
    url,
    blocks: [
      {
        kind: "fields",
        path: p,
        title: "Card, menu & search engines",
        fields: [
          { key: "navLabel", label: "Service name", hint: "Shown on the services overview card and the \"Next service\" link." },
          { key: "cardTag", label: "Card tag" },
          { key: "summary", label: "Card summary", type: "textarea" },
          { key: "inquiry", label: "Contact form inquiry type", hint: "Preselected in the form on this page." },
          { key: "seoTitle", label: "Page title" },
          { key: "seoDescription", label: "Meta description", type: "textarea" },
        ],
      },
      {
        kind: "fields",
        path: `${p}.hero`,
        title: "Hero",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Headline" },
          { key: "titleHighlight", label: "Headline — gold line" },
          { key: "intro", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
          { key: "primaryButton", label: "Primary button (jumps to pricing)" },
          { key: "secondaryButton", label: "Secondary button (jumps to contact)" },
          { key: "note", label: "Small note under the buttons", type: "textarea" },
        ],
      },
      {
        kind: "list",
        path: `${p}.stats`,
        title: "Hero highlights",
        itemName: "highlight",
        summaryKey: "value",
        fields: [
          { key: "value", label: "Value" },
          { key: "label", label: "Label" },
        ],
        newItem: { value: "—", label: "New highlight" },
      },
      {
        kind: "fields",
        path: `${p}.overview`,
        title: "Overview",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Heading" },
          { key: "titleHighlight", label: "Heading — gold line" },
          { key: "text", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
        ],
      },
      {
        kind: "list",
        path: `${p}.audience`,
        title: "Who it is for",
        itemName: "audience",
        summaryKey: "title",
        fields: [
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea" },
        ],
        newItem: { title: "New audience", text: "" },
      },
      {
        kind: "fields",
        path: `${p}.features`,
        title: "Features — heading",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Heading" },
          { key: "intro", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
        ],
      },
      {
        kind: "list",
        path: `${p}.features.items`,
        title: "Features",
        itemName: "feature",
        summaryKey: "title",
        fields: [
          { key: "tag", label: "Tag" },
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea" },
        ],
        newItem: { tag: "NEW", title: "New feature", text: "" },
      },
      {
        kind: "fields",
        path: `${p}.process`,
        title: "Process — heading",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Heading" },
        ],
      },
      {
        kind: "list",
        path: `${p}.process.steps`,
        title: "Process steps",
        itemName: "step",
        summaryKey: "title",
        fields: [
          { key: "step", label: "Number" },
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea" },
        ],
        newItem: { step: "05", title: "New step", text: "" },
      },
      {
        kind: "fields",
        path: `${p}.pricing`,
        title: "Pricing — heading",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Heading" },
          { key: "titleHighlight", label: "Heading — gold line" },
          { key: "intro", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
          { key: "note", label: "Fine print under the plans", type: "textarea" },
          { key: "subscribeUrl", label: "Subscribe link (all plans)", hint: "Every plan button on this page opens this link in a new tab. Leave empty to send visitors to the contact form." },
        ],
      },
      {
        kind: "list",
        path: `${p}.plans`,
        title: "Pricing plans",
        itemName: "plan",
        summaryKey: "name",
        hint: "The first plan's price is shown as \"Starting from\" on the services overview page.",
        fields: [
          { key: "name", label: "Plan name" },
          { key: "badge", label: "Badge", hint: "Optional, e.g. MOST CHOSEN." },
          { key: "price", label: "Price", hint: "Written as shown, e.g. ₹4,999." },
          { key: "period", label: "Billing period", hint: "e.g. per month, one-time." },
          { key: "description", label: "Short description", type: "textarea" },
          { key: "features", label: "Included features", type: "textarea", hint: "One feature per line." },
          { key: "ctaLabel", label: "Button label" },
          { key: "highlighted", label: "Highlight this plan (gold card)", type: "boolean" },
        ],
        newItem: {
          name: "New plan",
          badge: "",
          price: "₹0",
          period: "per month",
          description: "",
          features: "Feature one\nFeature two",
          ctaLabel: "Get started",
          highlighted: false,
        },
      },
      {
        kind: "fields",
        path: `${p}.faq`,
        title: "FAQ — heading",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Heading" },
        ],
      },
      {
        kind: "list",
        path: `${p}.faq.items`,
        title: "Questions",
        itemName: "question",
        summaryKey: "question",
        fields: [
          { key: "question", label: "Question" },
          { key: "answer", label: "Answer", type: "textarea", hint: BOLD_HINT },
        ],
        newItem: { question: "New question?", answer: "" },
      },
      {
        kind: "fields",
        path: p,
        title: "Risk disclosure",
        fields: [{ key: "disclaimer", label: "Disclosure text", type: "textarea", hint: BOLD_HINT }],
      },
      {
        kind: "fields",
        path: `${p}.cta`,
        title: "Contact section",
        fields: [
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Heading" },
          { key: "titleHighlight", label: "Heading — gold line" },
          { key: "text", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
        ],
      },
    ],
  };
}

SECTIONS.push(
  {
    id: "services-hub",
    group: "Service pages",
    title: "Services overview",
    description: "The /services page. Cards pull their name, tag, summary and starting price from each service.",
    url: "/services",
    blocks: [
      {
        kind: "fields",
        path: "services.hub",
        fields: [
          { key: "seoTitle", label: "Page title" },
          { key: "seoDescription", label: "Meta description", type: "textarea" },
          { key: "eyebrow", label: "Eyebrow" },
          { key: "title", label: "Headline" },
          { key: "titleHighlight", label: "Headline — gold line" },
          { key: "intro", label: "Paragraph", type: "textarea", hint: BOLD_HINT },
          { key: "cardCta", label: "Card link text" },
          { key: "priceLabel", label: "Price label (e.g. Starting from)" },
          { key: "compareEyebrow", label: "Commitments — eyebrow" },
          { key: "compareTitle", label: "Commitments — heading" },
        ],
      },
      {
        kind: "list",
        path: "services.hub.commitments",
        title: "Commitments",
        itemName: "commitment",
        summaryKey: "title",
        fields: [
          { key: "title", label: "Title" },
          { key: "text", label: "Text", type: "textarea" },
        ],
        newItem: { title: "New commitment", text: "" },
      },
    ],
  },
  raComplianceSection(),
  ...TRADING_PAGES.map(serviceSection),
  dark50Section(),
);
