// Turns the profile editor's form fields into a Profile. Pure, so it's tested directly.

import { DAYS, normaliseProfile, type Profile } from "../lib/profile";

export interface FormLike {
  get(name: string): unknown;
}

function s(f: FormLike, name: string): string {
  const v = f.get(name);
  return typeof v === "string" ? v : "";
}

function rows<T>(f: FormLike, prefix: string, max: number, read: (i: number) => T | null): T[] {
  const out: T[] = [];
  for (let i = 0; i < max; i++) {
    const r = read(i);
    if (r) out.push(r);
  }
  return out;
}

export function profileFromForm(f: FormLike): Profile {
  return normaliseProfile({
    name: s(f, "name"),
    tagline: s(f, "tagline"),
    description: s(f, "description"),
    category: s(f, "category"),
    phone: s(f, "phone"),
    email: s(f, "email"),
    website: s(f, "website"),
    address: {
      street: s(f, "street"),
      city: s(f, "city"),
      region: s(f, "region"),
      postalCode: s(f, "postalCode"),
      country: s(f, "country"),
    },
    areaServed: s(f, "areaServed"),
    timezone: s(f, "timezone"),
    hours: DAYS.map((day) => ({
      day,
      closed: s(f, `hours.${day}.closed`) === "on",
      opens: s(f, `hours.${day}.opens`),
      closes: s(f, `hours.${day}.closes`),
    })),
    hoursNote: s(f, "hoursNote"),
    services: rows(f, "svc", 80, (i) => {
      const name = s(f, `svc.${i}.name`).trim();
      if (!name || s(f, `svc.${i}.remove`) === "on") return null;
      return {
        name,
        price: s(f, `svc.${i}.price`),
        duration: s(f, `svc.${i}.duration`),
        description: s(f, `svc.${i}.description`),
        bookable: s(f, `svc.${i}.bookable`) === "on",
      };
    }),
    faqs: rows(f, "faq", 80, (i) => {
      const q = s(f, `faq.${i}.q`).trim();
      const a = s(f, `faq.${i}.a`).trim();
      if (!q || !a || s(f, `faq.${i}.remove`) === "on") return null;
      return { q, a };
    }),
    policies: rows(f, "pol", 30, (i) => {
      const title = s(f, `pol.${i}.title`).trim();
      const text = s(f, `pol.${i}.text`).trim();
      if (!title || !text || s(f, `pol.${i}.remove`) === "on") return null;
      return { title, text };
    }),
    languages: s(f, "languages"),
    acceptsBookings: s(f, "acceptsBookings") === "on",
    acceptsQuotes: s(f, "acceptsQuotes") === "on",
    responseTime: s(f, "responseTime"),
  });
}
