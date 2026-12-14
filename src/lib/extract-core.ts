// Turns collected page data into a draft Profile using rules only. Pure: tested without a Worker runtime.

import { DAYS, emptyProfile, normaliseProfile, normaliseTime, type Day, type DayHours, type Profile, type Service } from "./profile";

export interface PageData {
  url: string;
  title: string;
  metaDescription: string;
  siteName: string;
  jsonLd: string[];
  tel: string[];
  mailto: string[];
  headings: { level: number; text: string }[];
  links: { href: string; text: string }[];
  text: string;
  /** Text of <address> elements, if any. */
  addresses?: string[];
}

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", pound: "£", euro: "€", copy: "©", reg: "®", trade: "™", middot: "·",
  bull: "•", eacute: "é", egrave: "è", aacute: "á", oacute: "ó", uuml: "ü", ouml: "ö", auml: "ä", ccedil: "ç", ntilde: "ñ",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

const LOCAL_TYPES = /LocalBusiness|Dentist|Clinic|Physician|Salon|Spa|Plumber|Electrician|HVAC|Locksmith|Contractor|Painter|Repair|Restaurant|Cafe|Bakery|Store|Service|Agent|Agency|Care|Organization|Optician|Pharmacy|HealthClub|MovingCompany|Roofing/i;

function flattenJsonLd(blocks: string[]): any[] {
  const out: any[] = [];
  const visit = (v: any) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(visit);
    out.push(v);
    if (Array.isArray(v["@graph"])) v["@graph"].forEach(visit);
  };
  for (const b of blocks) {
    try {
      visit(JSON.parse(b));
    } catch {
      /* ignore broken JSON-LD */
    }
  }
  return out;
}

function types(o: any): string[] {
  const t = o?.["@type"];
  return Array.isArray(t) ? t.map(String) : t ? [String(t)] : [];
}

function str(v: unknown): string {
  if (typeof v === "string") return decodeEntities(v).trim();
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return str(v[0]);
  if (v && typeof v === "object" && "name" in (v as any)) return str((v as any).name);
  return "";
}

const DAY_ABBR: Record<string, Day> = { mo: "Monday", tu: "Tuesday", we: "Wednesday", th: "Thursday", fr: "Friday", sa: "Saturday", su: "Sunday" };

function dayFrom(v: string): Day | null {
  const k = v.replace(/^https?:\/\/schema\.org\//i, "").slice(0, 2).toLowerCase();
  return DAY_ABBR[k] ?? null;
}

function expandDays(spec: string): Day[] {
  // "Mo-Fr", "Mo,We,Fr", "Sa"
  const out: Day[] = [];
  for (const part of spec.split(",")) {
    const [a, b] = part.split("-").map((x) => dayFrom(x.trim()));
    if (a && b) {
      let i = DAYS.indexOf(a);
      const end = DAYS.indexOf(b);
      for (let n = 0; n < 7; n++) {
        out.push(DAYS[i]!);
        if (i === end) break;
        i = (i + 1) % 7;
      }
    } else if (a) out.push(a);
  }
  return out;
}

export function hoursFromSchema(o: any): DayHours[] | null {
  const map = new Map<Day, DayHours>();
  const specs = o?.openingHoursSpecification;
  for (const s of Array.isArray(specs) ? specs : specs ? [specs] : []) {
    const days = Array.isArray(s?.dayOfWeek) ? s.dayOfWeek : [s?.dayOfWeek];
    for (const d of days) {
      const day = typeof d === "string" ? dayFrom(d) : null;
      const opens = normaliseTime(s?.opens);
      const closes = normaliseTime(s?.closes);
      if (day && opens && closes) map.set(day, { day, closed: false, opens, closes });
    }
  }
  const oh = o?.openingHours;
  for (const line of Array.isArray(oh) ? oh : oh ? [oh] : []) {
    // "Mo-Fr 09:00-17:00"
    const m = String(line).match(/^\s*([A-Za-z,\- ]+?)\s+(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
    if (!m) continue;
    for (const day of expandDays(m[1]!.replace(/\s/g, ""))) {
      map.set(day, { day, closed: false, opens: normaliseTime(m[2]), closes: normaliseTime(m[3]) });
    }
  }
  if (!map.size) return null;
  return DAYS.map((day) => map.get(day) ?? { day, closed: true, opens: "", closes: "" });
}

const DAY_WORD = "(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)";
const TIME = "(\\d{1,2}(?:[:.]\\d{2})?\\s*(?:am|pm|a\\.m\\.|p\\.m\\.)?)";

function timeText(s: string): string {
  return s.toLowerCase().replace(/a\.m\./g, "am").replace(/p\.m\./g, "pm").replace(/(\d)\.(\d{2})/, "$1:$2");
}

/** "Mon–Fri 9am–5pm", "Saturday: 10:00 - 14:00", "Sunday closed" in page text. */
export function hoursFromText(text: string): DayHours[] | null {
  const map = new Map<Day, DayHours>();
  const re = new RegExp(`${DAY_WORD}(?:\\s*(?:-|–|—|to)\\s*${DAY_WORD})?\\s*:?\\s*(?:${TIME}\\s*(?:-|–|—|to)\\s*${TIME}|(closed))`, "gi");
  for (const m of text.matchAll(re)) {
    const a = dayFrom(m[1]!);
    const b = m[2] ? dayFrom(m[2]) : null;
    const days = a && b ? expandDays(`${a.slice(0, 2)}-${b.slice(0, 2)}`) : a ? [a] : [];
    for (const day of days) {
      if (m[5]) map.set(day, { day, closed: true, opens: "", closes: "" });
      else {
        const opens = normaliseTime(timeText(m[3]!));
        const closes = normaliseTime(timeText(m[4]!));
        if (opens && closes) map.set(day, { day, closed: false, opens, closes });
      }
    }
  }
  if (map.size < 2) return null;
  return DAYS.map((day) => map.get(day) ?? { day, closed: true, opens: "", closes: "" });
}

const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,5}\)[\s.-]?)?\d{2,5}[\s.-]\d{3,4}[\s.-]?\d{0,4}/g;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function firstPhone(text: string): string {
  for (const m of text.matchAll(PHONE_RE)) {
    const digits = m[0].replace(/\D/g, "");
    if (digits.length >= 9 && digits.length <= 15 && !/^(19|20)\d{2}/.test(m[0].trim())) return m[0].trim();
  }
  return "";
}

const GENERIC_HEADINGS = /^(home|about|about us|contact|contact us|services|our services|pricing|prices|faq|faqs|blog|news|menu|gallery|testimonials|reviews|team|our team|book now|book online|get in touch|follow us|location|opening hours|hours|find us|why choose us|payments?|payment options|insurance|parking|accessibility|directions|our location|locations|map|careers|jobs|meet the team|our story|mission|policies|cancellation policy|newsletter signup|social|follow|share|welcome.*|copyright.*|privacy.*|terms.*|cookies?.*|subscribe.*|newsletter)$/i;

const SERVICE_PAGE = /service|treatment|pricing|price|menu|what-we-do|offer|rates/i;

const PRICE_RE = /([£$€]\s?\d[\d,]*(?:\.\d{2})?(?:\s?(?:–|-|to)\s?[£$€]?\s?\d[\d,]*(?:\.\d{2})?)?|\bfrom\s+[£$€]\s?\d[\d,]*|\bfree\b)/i;

function servicesFromPages(pages: PageData[]): Service[] {
  const out: Service[] = [];
  const seen = new Set<string>();
  const ordered = [...pages].sort((a, b) => Number(SERVICE_PAGE.test(b.url)) - Number(SERVICE_PAGE.test(a.url)));
  for (const p of ordered) {
    const isServicePage = SERVICE_PAGE.test(p.url);
    for (const h of p.headings) {
      if (h.level < 2 || h.level > 4) continue;
      const name = h.text.replace(/\s+/g, " ").trim();
      if (name.length < 3 || name.length > 60 || GENERIC_HEADINGS.test(name) || /[?!]$/.test(name)) continue;
      if (!isServicePage && out.length >= 6) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      // Look for a price near the heading in the page text.
      const idx = p.text.indexOf(name);
      const near = idx >= 0 ? p.text.slice(idx + name.length, idx + name.length + 160) : "";
      const price = near.match(PRICE_RE)?.[0] ?? "";
      const dur = near.match(/\b\d{1,3}\s?(?:min(?:ute)?s?|hrs?|hours?)\b/i)?.[0] ?? "";
      out.push({ name, description: "", price, duration: dur, bookable: true });
      if (out.length >= 20) return out;
    }
  }
  return out;
}

function offersFromSchema(o: any): Service[] {
  const out: Service[] = [];
  const push = (item: any, offer?: any) => {
    const name = str(item?.name ?? item?.itemOffered?.name);
    if (!name) return;
    const p = offer?.price ?? item?.price ?? item?.priceSpecification?.price ?? item?.offers?.price;
    const cur = str(offer?.priceCurrency ?? offer?.priceSpecification?.priceCurrency ?? item?.priceCurrency ?? item?.priceSpecification?.priceCurrency ?? "");
    out.push({
      name,
      description: str(item?.description ?? item?.itemOffered?.description),
      price: p !== undefined && p !== "" ? `${cur ? cur + " " : ""}${str(p)}` : "",
      duration: "",
      bookable: true,
    });
  };
  const offers = o?.makesOffer;
  for (const off of Array.isArray(offers) ? offers : offers ? [offers] : []) push(off?.itemOffered ?? off, off);
  const catalog = o?.hasOfferCatalog;
  const walk = (c: any) => {
    for (const el of Array.isArray(c?.itemListElement) ? c.itemListElement : []) {
      if (el?.itemListElement) walk(el);
      else push(el?.itemOffered ?? el, el);
    }
  };
  if (catalog) walk(catalog);
  return out;
}

function faqsFromSchema(objs: any[]): { q: string; a: string }[] {
  const out: { q: string; a: string }[] = [];
  for (const o of objs) {
    if (!types(o).includes("FAQPage")) continue;
    for (const q of Array.isArray(o.mainEntity) ? o.mainEntity : []) {
      const question = str(q?.name);
      const answer = str(q?.acceptedAnswer?.text).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (question && answer) out.push({ q: question, a: answer });
    }
  }
  return out;
}

const GENERIC_TITLE = /^(home|homepage|home page|welcome|index|main|official site|official website|contact|contact us|about|about us|services|our services|prices|pricing|faq|faqs|blog|book|book online|book now|gallery|news|shop|menu)$/i;

function titleParts(title: string): string[] {
  return decodeEntities(title)
    .split(/\s+[|–—·:»•-]\s+/)
    .map((x) => x.trim())
    .filter((x) => x && !GENERIC_TITLE.test(x) && x.length <= 80);
}

/**
 * The business name is usually the part of the <title> that every page shares
 * ("Services | Bright Smile", "Contact | Bright Smile"). With one page, take the
 * first part that isn't a generic word like "Home".
 */
export function brandFromTitles(pages: PageData[]): string {
  const counts = new Map<string, { text: string; n: number; firstSeen: number }>();
  pages.forEach((pg, pageIndex) => {
    const seen = new Set<string>();
    titleParts(pg.title).forEach((part, i) => {
      const key = part.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const c = counts.get(key);
      if (c) c.n++;
      else counts.set(key, { text: part, n: 1, firstSeen: pageIndex * 10 + i });
    });
  });
  const ranked = [...counts.values()].sort((a, b) => b.n - a.n || a.firstSeen - b.firstSeen);
  if (ranked[0] && ranked[0].n >= 2) return ranked[0].text;
  return titleParts(pages[0]?.title ?? "")[0] ?? "";
}

const POSTCODE_RES = [
  /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/, // UK
  /\b[A-Z]\d[A-Z] ?\d[A-Z]\d\b/, // Canada
  /\b\d{5}(?:-\d{4})?\b/, // US ZIP, many EU countries
];

/** "14 Otley Road, Headingley, Leeds LS6 3AA" → street, city, postcode. Best effort; the owner checks it. */
export function parseAddress(text: string): { street: string; city: string; region: string; postalCode: string; country: string } | null {
  const flat = decodeEntities(text).replace(/\s*\n\s*/g, ", ").replace(/\s+/g, " ").replace(/(,\s*)+/g, ", ").trim().replace(/^,|,$/g, "");
  if (flat.length < 8 || flat.length > 200 || !/\d/.test(flat)) return null;
  const parts = flat.split(/\s*,\s*/).filter(Boolean);
  let postalCode = "";
  let postalIdx = -1;
  for (let i = parts.length - 1; i >= 0 && !postalCode; i--) {
    for (const re of POSTCODE_RES) {
      const m = parts[i]!.toUpperCase().match(re);
      if (m && !(i === 0 && /^\d+\s/.test(parts[i]!))) {
        postalCode = m[0];
        postalIdx = i;
        break;
      }
    }
  }
  const street = parts[0] ?? "";
  let city = "";
  let region = "";
  if (postalIdx > 0) {
    const withoutCode = parts[postalIdx]!.replace(new RegExp(postalCode.replace(/\s/g, "\\s?"), "i"), "").trim();
    if (withoutCode && !/^\d/.test(withoutCode)) {
      // "Leeds LS6 3AA" or "Springfield, IL 62701"
      if (/^[A-Z]{2}$/.test(withoutCode)) {
        region = withoutCode;
        city = parts[postalIdx - 1] ?? "";
      } else city = withoutCode;
    } else city = postalIdx - 1 > 0 ? parts[postalIdx - 1]! : "";
  } else if (parts.length >= 2) {
    city = parts[parts.length - 1]!;
  }
  if (city === street) city = "";
  return { street, city, region, postalCode, country: "" };
}

/** Rule-based draft profile from up to a handful of pages. */
export function heuristicProfile(pages: PageData[], sourceUrl: string): Profile {
  const p = emptyProfile();
  const home = pages[0];
  const objs = pages.flatMap((pg) => flattenJsonLd(pg.jsonLd));
  const biz = objs.find((o) => types(o).some((t) => LOCAL_TYPES.test(t)) && o.name);

  if (biz) {
    p.name = str(biz.name);
    p.description = str(biz.description);
    p.phone = str(biz.telephone);
    p.email = str(biz.email).replace(/^mailto:/i, "");
    const t = types(biz).find((x) => x !== "LocalBusiness") ?? "LocalBusiness";
    p.category = t;
    const a = biz.address;
    if (a && typeof a === "object") {
      p.address = {
        street: str(a.streetAddress),
        city: str(a.addressLocality),
        region: str(a.addressRegion),
        postalCode: str(a.postalCode),
        country: str(a.addressCountry),
      };
    } else if (typeof a === "string") p.address.street = a;
    const hrs = hoursFromSchema(biz);
    if (hrs) p.hours = hrs;
    const area = biz.areaServed;
    p.areaServed = (Array.isArray(area) ? area : area ? [area] : []).map(str).filter(Boolean);
    p.services = offersFromSchema(biz);
    if (biz.priceRange) p.policies.push({ title: "Price range", text: str(biz.priceRange) });
  }

  if (!p.name && home) p.name = decodeEntities(home.siteName) || brandFromTitles(pages);
  if (!p.address.street && !p.address.city) {
    const addr = pages.flatMap((pg) => pg.addresses ?? []).map(parseAddress).find(Boolean);
    if (addr) p.address = addr;
  }
  if (!p.description && home) p.description = decodeEntities(home.metaDescription);
  const allText = pages.map((pg) => pg.text).join("\n");
  if (!p.phone) p.phone = pages.flatMap((pg) => pg.tel)[0] ?? firstPhone(allText);
  if (!p.email) {
    p.email = pages.flatMap((pg) => pg.mailto)[0] ?? "";
    if (!p.email) {
      const found = allText.match(EMAIL_RE)?.find((e) => !/\.(png|jpe?g|gif|webp|svg)$/i.test(e) && !/example\.|sentry|wixpress/i.test(e));
      p.email = found ?? "";
    }
  }
  if (p.hours.every((h) => h.closed)) {
    const fromText = hoursFromText(allText);
    if (fromText) p.hours = fromText;
  }
  if (p.services.length === 0) p.services = servicesFromPages(pages);
  p.faqs = faqsFromSchema(objs);
  p.website = sourceUrl;
  return normaliseProfile(p);
}

/** Which same-site links are worth reading for a profile (services, prices, contact, FAQs). */
export function pickUsefulLinks(home: PageData, max = 4): string[] {
  const base = new URL(home.url);
  const scored: { url: string; score: number }[] = [];
  const seen = new Set<string>([base.href.replace(/#.*$/, "")]);
  for (const l of home.links) {
    let u: URL;
    try {
      u = new URL(l.href, base);
    } catch {
      continue;
    }
    if (u.origin !== base.origin) continue;
    u.hash = "";
    if (/\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp4|mp3)$/i.test(u.pathname)) continue;
    const key = u.href;
    if (seen.has(key)) continue;
    seen.add(key);
    const hay = `${u.pathname} ${l.text}`.toLowerCase();
    let score = 0;
    if (/service|treatment|what we do|our work/.test(hay)) score += 5;
    if (/pric|rates|fees|cost|menu/.test(hay)) score += 5;
    if (/contact|find us|location|visit/.test(hay)) score += 4;
    if (/faq|questions/.test(hay)) score += 4;
    if (/hours|opening/.test(hay)) score += 3;
    if (/about/.test(hay)) score += 2;
    if (/book|appointment/.test(hay)) score += 2;
    if (/blog|news|post|article|privacy|terms|cookie|login|cart|account/.test(hay)) score -= 6;
    if (score > 0) scored.push({ url: key, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, max).map((s) => s.url);
}

/** Merge an AI draft over the rule-based one. Structured facts found in JSON-LD win over the model. */
export function mergeProfiles(rules: Profile, ai: Profile, hadJsonLd: boolean): Profile {
  const pick = <T>(aiVal: T, ruleVal: T, preferRules: boolean): T => {
    const empty = (v: unknown) => v === "" || (Array.isArray(v) && v.length === 0);
    if (preferRules && !empty(ruleVal)) return ruleVal;
    return empty(aiVal) ? ruleVal : aiVal;
  };
  const rulesHaveHours = rules.hours.some((h) => !h.closed);
  const aiHasHours = ai.hours.some((h) => !h.closed);
  return normaliseProfile({
    ...ai,
    name: pick(ai.name, rules.name, hadJsonLd),
    phone: pick(ai.phone, rules.phone, true),
    email: pick(ai.email, rules.email, true),
    website: rules.website || ai.website,
    address: hadJsonLd && rules.address.street ? rules.address : ai.address.street || ai.address.city ? ai.address : rules.address,
    hours: rulesHaveHours && (hadJsonLd || !aiHasHours) ? rules.hours : aiHasHours ? ai.hours : rules.hours,
    services: ai.services.length ? ai.services : rules.services,
    faqs: ai.faqs.length >= rules.faqs.length ? ai.faqs : rules.faqs,
    category: ai.category !== "LocalBusiness" ? ai.category : rules.category,
    areaServed: pick(ai.areaServed, rules.areaServed, false),
    description: pick(ai.description, rules.description, false),
  });
}

/** Condensed text for the model: headings and body, trimmed to a budget. */
export function condensePages(pages: PageData[], budget = 12000): string {
  const per = Math.floor(budget / Math.max(1, pages.length));
  return pages
    .map((p) => {
      const head = `### Page: ${p.url}\nTitle: ${p.title}\n${p.metaDescription ? `Description: ${p.metaDescription}\n` : ""}`;
      return (head + p.text).slice(0, per);
    })
    .join("\n\n");
}
