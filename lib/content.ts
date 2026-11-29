import defaults from "@/content/landing.json";
import { SERVICE_ROUTES } from "@/lib/services";

/* Every editable string on the landing page. The JSON file is the schema. */
export type LandingContent = typeof defaults;

export const DEFAULT_CONTENT: LandingContent = defaults;

export const CONTENT_TAG = "landing-content";

/*
 * Lists whose length is tied to the page's animation or chart geometry
 * (candle highlights, the five-stage timeline, seal lenses…). Their items can
 * be edited but not added or removed.
 */
export const FIXED_LENGTH_LISTS = new Set([
  "market.concepts",
  "philosophy.principles",
  "strategy.stages",
  "governance.stats",
  "governance.lenses",
  /* Dark 50 Band: each item is bound to a chart, rule state, icon or statistic */
  "dark50.method.steps",
  "dark50.method.rules",
  "dark50.why.cards",
  "dark50.results.stats",
]);

const MAX_STRING = 5000;
const MAX_LIST = 60;

/*
 * Coerces untrusted input into the shape of the template: unknown keys are
 * dropped, missing or mistyped values fall back to the defaults. Used both
 * to validate admin saves and to read stored content written by an older
 * version of the schema.
 */
export function sanitizeContent(input: unknown): LandingContent {
  const content = coerce(input, DEFAULT_CONTENT, "") as LandingContent;
  return linkServicePages(upgradeContent(content, storedVersion(input)));
}

/* Content saved before `schemaVersion` existed counts as version 1 */
function storedVersion(input: unknown): number {
  const version = (input as { schemaVersion?: unknown } | null)?.schemaVersion;
  return typeof version === "number" ? version : 1;
}

/*
 * One-time upgrades for stored content written by an older schema. Saved lists
 * replace the bundled defaults wholesale, so items added to the defaults later
 * would otherwise never reach the live site. Each step runs only for content
 * older than its version; once the admin saves, the new version is stored and
 * any of these items the admin deletes stay deleted.
 */
function upgradeContent(content: LandingContent, version: number): LandingContent {
  if (version >= 2) return content;

  /* v2: Dark 50 Bands menu link, yearly plans, ₹ on every plan price */
  const hasLink = (href: string) => content.nav.primary.some((link) => link.href === href);
  const newLinks = DEFAULT_CONTENT.nav.primary.filter((link) => link.href === "/dark-50-bands" && !hasLink(link.href));

  const services = { ...content.services };
  for (const { key } of SERVICE_ROUTES) {
    if (key === "raCompliance") continue;
    const service = services[key];
    if (!service.plans.length) continue;
    const yearly = DEFAULT_CONTENT.services[key].plans.find((plan) => plan.name.toLowerCase() === "yearly");
    const hasYearly = service.plans.some((plan) => plan.name.trim().toLowerCase() === "yearly");
    const plans = [...service.plans, ...(yearly && !hasYearly ? [yearly] : [])].map((plan) =>
      /^\d[\d,]*$/.test(plan.price.trim()) ? { ...plan, price: `₹${plan.price.trim()}` } : plan,
    );
    services[key] = { ...service, plans };
  }

  return { ...content, nav: { ...content.nav, primary: [...content.nav.primary, ...newLinks] }, services };
}

/*
 * Content saved before the service pages existed points the service menu
 * links at in-page anchors (#contact, #edge). Any menu link named after a
 * service that still points at an anchor is sent to that service's page.
 */
function linkServicePages(content: LandingContent): LandingContent {
  const pages = new Map<string, string>();
  for (const { slug, key } of SERVICE_ROUTES) {
    const url = `/services/${slug}`;
    pages.set(content.services[key].navLabel.trim().toLowerCase(), url);
    pages.set(DEFAULT_CONTENT.services[key].navLabel.trim().toLowerCase(), url);
  }
  const fix = <T extends { label: string; href: string }>(link: T): T => {
    const url = pages.get(link.label.trim().toLowerCase());
    return url && (link.href.startsWith("#") || !link.href) ? { ...link, href: url } : link;
  };
  return {
    ...content,
    nav: { ...content.nav, primary: content.nav.primary.map(fix), more: content.nav.more.map(fix) },
  };
}

function coerce(value: unknown, template: unknown, path: string): unknown {
  if (Array.isArray(template)) {
    const fallbackItem = template[0];
    const list = Array.isArray(value) ? value : template;
    if (FIXED_LENGTH_LISTS.has(path)) {
      return template.map((item, i) => coerce(list[i], item, `${path}[]`));
    }
    return list.slice(0, MAX_LIST).map((item, i) => coerce(item, template[i] ?? fallbackItem, `${path}[]`));
  }

  if (template !== null && typeof template === "object") {
    const source = value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
    return Object.fromEntries(
      Object.entries(template).map(([key, item]) => [
        key,
        coerce(source[key], item, path ? `${path}.${key}` : key),
      ]),
    );
  }

  if (typeof template === "string") {
    return typeof value === "string" ? value.slice(0, MAX_STRING) : template;
  }
  if (typeof template === "number") {
    const n = typeof value === "string" ? Number(value) : value;
    return typeof n === "number" && Number.isFinite(n) ? n : template;
  }
  if (typeof template === "boolean") {
    return typeof value === "boolean" ? value : template;
  }
  return template;
}
