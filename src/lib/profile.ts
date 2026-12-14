// The business profile: the single source of truth every surface (hosted page, llms.txt,
// JSON-LD, WebMCP tools, MCP endpoint) is generated from.

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export type Day = (typeof DAYS)[number];

export interface DayHours {
  day: Day;
  closed: boolean;
  opens: string; // "09:00"
  closes: string; // "17:30"
}

export interface Service {
  name: string;
  description: string;
  price: string; // free text: "$80", "from £40", "Free consultation"
  duration: string; // free text: "45 min"
  bookable: boolean;
}

export interface Faq {
  q: string;
  a: string;
}

export interface Policy {
  title: string;
  text: string;
}

export interface Address {
  street: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
}

export interface Profile {
  name: string;
  tagline: string;
  description: string;
  category: string; // schema.org type, e.g. "Dentist", "HairSalon", "Plumber", "LocalBusiness"
  phone: string;
  email: string;
  website: string;
  address: Address;
  areaServed: string[];
  timezone: string; // IANA, e.g. "America/New_York"
  hours: DayHours[];
  hoursNote: string;
  services: Service[];
  faqs: Faq[];
  policies: Policy[];
  languages: string[];
  acceptsBookings: boolean;
  acceptsQuotes: boolean;
  responseTime: string; // "We reply within one working day"
}

export const LIMITS = {
  name: 120,
  tagline: 160,
  description: 2000,
  shortText: 200,
  longText: 1500,
  services: 60,
  faqs: 60,
  policies: 20,
  areas: 30,
  languages: 15,
} as const;

// schema.org LocalBusiness subtypes we offer in the editor. Anything else falls back to LocalBusiness.
export const CATEGORIES = [
  "LocalBusiness",
  "Dentist",
  "MedicalClinic",
  "Physician",
  "Optician",
  "Pharmacy",
  "VeterinaryCare",
  "HairSalon",
  "BeautySalon",
  "DaySpa",
  "NailSalon",
  "HealthClub",
  "Plumber",
  "Electrician",
  "HVACBusiness",
  "Locksmith",
  "RoofingContractor",
  "HousePainter",
  "GeneralContractor",
  "MovingCompany",
  "AutoRepair",
  "Restaurant",
  "CafeOrCoffeeShop",
  "Bakery",
  "LegalService",
  "AccountingService",
  "RealEstateAgent",
  "InsuranceAgency",
  "ChildCare",
  "EducationalOrganization",
  "PetStore",
  "Store",
  "ProfessionalService",
] as const;

export function emptyProfile(): Profile {
  return {
    name: "",
    tagline: "",
    description: "",
    category: "LocalBusiness",
    phone: "",
    email: "",
    website: "",
    address: { street: "", city: "", region: "", postalCode: "", country: "" },
    areaServed: [],
    timezone: "UTC",
    hours: DAYS.map((day) => ({ day, closed: true, opens: "", closes: "" })),
    hoursNote: "",
    services: [],
    faqs: [],
    policies: [],
    languages: [],
    acceptsBookings: true,
    acceptsQuotes: true,
    responseTime: "",
  };
}

// ---------- normalisation: turns anything (AI output, form posts, old JSON) into a valid Profile ----------

export function clean(value: unknown, max: number): string {
  if (typeof value === "number") value = String(value);
  if (typeof value !== "string") return "";
  // Collapse whitespace, strip control characters.
  const s = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/[ \t]+/g, " ").trim();
  return s.length > max ? s.slice(0, max).trimEnd() : s;
}

function cleanMultiline(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const s = value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s.length > max ? s.slice(0, max).trimEnd() : s;
}

function bool(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (value === "on" || value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return fallback;
}

function list(value: unknown, maxItems: number, maxLen: number): string[] {
  const items = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[\n,;]/) : [];
  const out: string[] = [];
  for (const item of items) {
    const s = clean(item, maxLen);
    if (s && !out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normaliseTime(value: unknown): string {
  const s = clean(value, 20).toLowerCase().replace(/\s+/g, "");
  if (!s) return "";
  const m = s.match(/^(\d{1,2})(?:[:.h](\d{2}))?(am|pm|a|p)?$/);
  if (!m) return "";
  let h = Number(m[1]);
  const min = Number(m[2] ?? "0");
  const ampm = m[3];
  if (ampm) {
    if (h < 1 || h > 12) return "";
    const pm = ampm.startsWith("p");
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  if (h === 24 && min === 0) return "24:00";
  if (h > 23 || min > 59) return "";
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function isValidTimezone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function cleanUrl(value: unknown): string {
  const s = clean(value, 500);
  if (!s) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return "";
    return u.toString();
  } catch {
    return "";
  }
}

export function cleanEmail(value: unknown): string {
  const s = clean(value, 254).toLowerCase();
  return /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i.test(s) ? s : "";
}

export function normaliseProfile(input: unknown): Profile {
  const p = (input && typeof input === "object" ? input : {}) as Record<string, any>;
  const base = emptyProfile();

  const hoursIn: any[] = Array.isArray(p.hours) ? p.hours : [];
  const hours: DayHours[] = DAYS.map((day) => {
    const h = hoursIn.find((x) => x && typeof x === "object" && String(x.day).toLowerCase().startsWith(day.slice(0, 3).toLowerCase()));
    if (!h) return { day, closed: true, opens: "", closes: "" };
    const opens = normaliseTime(h.opens);
    const closes = normaliseTime(h.closes);
    const closed = bool(h.closed, false) || !opens || !closes;
    return { day, closed, opens: closed ? "" : opens, closes: closed ? "" : closes };
  });

  const services: Service[] = (Array.isArray(p.services) ? p.services : [])
    .map((s: any) => ({
      name: clean(s?.name, LIMITS.shortText),
      description: clean(s?.description, LIMITS.longText),
      price: clean(s?.price, 80),
      duration: clean(s?.duration, 80),
      bookable: bool(s?.bookable, true),
    }))
    .filter((s: Service) => s.name)
    .slice(0, LIMITS.services);

  const faqs: Faq[] = (Array.isArray(p.faqs) ? p.faqs : [])
    .map((f: any) => ({ q: clean(f?.q ?? f?.question, LIMITS.shortText * 2), a: cleanMultiline(f?.a ?? f?.answer, LIMITS.longText) }))
    .filter((f: Faq) => f.q && f.a)
    .slice(0, LIMITS.faqs);

  const policies: Policy[] = (Array.isArray(p.policies) ? p.policies : [])
    .map((x: any) => ({ title: clean(x?.title, LIMITS.shortText), text: cleanMultiline(x?.text, LIMITS.longText) }))
    .filter((x: Policy) => x.title && x.text)
    .slice(0, LIMITS.policies);

  const a = (p.address && typeof p.address === "object" ? p.address : {}) as Record<string, unknown>;
  const category = clean(p.category, 60);
  const tz = clean(p.timezone, 60);

  return {
    name: clean(p.name, LIMITS.name),
    tagline: clean(p.tagline, LIMITS.tagline),
    description: cleanMultiline(p.description, LIMITS.description),
    category: (CATEGORIES as readonly string[]).includes(category) ? category : "LocalBusiness",
    phone: clean(p.phone, 40),
    email: cleanEmail(p.email),
    website: cleanUrl(p.website),
    address: {
      street: clean(a.street, LIMITS.shortText),
      city: clean(a.city, 100),
      region: clean(a.region, 100),
      postalCode: clean(a.postalCode, 20),
      country: clean(a.country, 60),
    },
    areaServed: list(p.areaServed, LIMITS.areas, 100),
    timezone: isValidTimezone(tz) ? tz : base.timezone,
    hours,
    hoursNote: clean(p.hoursNote, LIMITS.shortText * 2),
    services,
    faqs,
    policies,
    languages: list(p.languages, LIMITS.languages, 40),
    acceptsBookings: bool(p.acceptsBookings, true),
    acceptsQuotes: bool(p.acceptsQuotes, true),
    responseTime: clean(p.responseTime, LIMITS.shortText),
  };
}

/** Problems that should stop a desk going live. */
export function publishProblems(p: Profile): string[] {
  const out: string[] = [];
  if (!p.name) out.push("Add the business name.");
  if (!p.description && !p.tagline) out.push("Add a short description of what the business does.");
  if (!p.phone && !p.email) out.push("Add a phone number or an email address so people can reach you without an assistant.");
  if (p.services.length === 0) out.push("Add at least one service.");
  return out;
}

// ---------- hours helpers ----------

export function formatHours(h: DayHours): string {
  return h.closed ? "Closed" : `${h.opens}–${h.closes}`;
}

/** Is the business open at `now` in its own timezone? Returns null if no hours are set. */
export function openNow(p: Profile, now: Date = new Date()): { open: boolean; localTime: string; day: Day } | null {
  if (p.hours.every((h) => h.closed)) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: p.timezone,
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const weekday = parts.find((x) => x.type === "weekday")?.value as Day;
  const hh = parts.find((x) => x.type === "hour")?.value ?? "00";
  const mm = parts.find((x) => x.type === "minute")?.value ?? "00";
  const t = `${hh}:${mm}`;
  const today = p.hours.find((h) => h.day === weekday);
  let open = false;
  if (today && !today.closed) {
    open = today.closes > today.opens ? t >= today.opens && t < today.closes : t >= today.opens || t < today.closes;
  }
  // Late-night hours that started yesterday (e.g. 18:00–02:00).
  if (!open) {
    const yIndex = (DAYS.indexOf(weekday) + 6) % 7;
    const y = p.hours[yIndex];
    if (y && !y.closed && y.closes < y.opens && t < y.closes) open = true;
  }
  return { open, localTime: t, day: weekday };
}

export function addressLine(a: Address): string {
  return [a.street, a.city, a.region, a.postalCode, a.country].filter(Boolean).join(", ");
}
