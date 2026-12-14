import { describe, expect, it } from "vitest";
import {
  brandFromTitles,
  condensePages,
  decodeEntities,
  heuristicProfile,
  hoursFromSchema,
  hoursFromText,
  mergeProfiles,
  parseAddress,
  pickUsefulLinks,
} from "../src/lib/extract-core";
import { normaliseProfile } from "../src/lib/profile";
import { pageData } from "./helpers";

describe("decodeEntities", () => {
  it("decodes named and numeric entities", () => {
    expect(decodeEntities("Fish &amp; Chips &#8211; &#x2014; &pound;5 &nbsp;x &bogus;")).toBe("Fish & Chips – — £5  x &bogus;");
  });
});

describe("hours", () => {
  it("reads openingHoursSpecification and openingHours strings", () => {
    const a = hoursFromSchema({ openingHoursSpecification: [{ dayOfWeek: ["https://schema.org/Monday", "Tuesday"], opens: "09:00", closes: "17:00" }] });
    expect(a?.[0]).toEqual({ day: "Monday", closed: false, opens: "09:00", closes: "17:00" });
    expect(a?.[1]?.closed).toBe(false);
    expect(a?.[2]?.closed).toBe(true);
    const b = hoursFromSchema({ openingHours: ["Mo-Fr 08:30-18:00", "Sa 10:00-14:00"] });
    expect(b?.filter((h) => !h.closed)).toHaveLength(6);
    expect(b?.[4]).toMatchObject({ day: "Friday", opens: "08:30", closes: "18:00" });
  });

  it("reads hours written in page text", () => {
    const h = hoursFromText("Monday – Friday: 8:00am – 6:00pm\nSat 9am-1pm\nSunday closed");
    expect(h?.[0]).toMatchObject({ opens: "08:00", closes: "18:00", closed: false });
    expect(h?.[5]).toMatchObject({ day: "Saturday", opens: "09:00", closes: "13:00" });
    expect(h?.[6]?.closed).toBe(true);
    expect(hoursFromText("We are open Monday")).toBeNull();
  });
});

describe("brandFromTitles", () => {
  it("picks the part shared across pages", () => {
    const pages = [pageData({ title: "Home | Bright Smile Hair – Leeds" }), pageData({ title: "Services | Bright Smile" }), pageData({ title: "Contact | Bright Smile" })];
    expect(brandFromTitles(pages)).toBe("Bright Smile");
  });
  it("skips generic words with one page", () => {
    expect(brandFromTitles([pageData({ title: "Welcome - Acme Plumbing" })])).toBe("Acme Plumbing");
  });
});

describe("parseAddress", () => {
  it("parses a UK address", () => {
    expect(parseAddress("14 Otley Road, Headingley, Leeds LS6 3AA")).toEqual({ street: "14 Otley Road", city: "Leeds", region: "", postalCode: "LS6 3AA", country: "" });
  });
  it("parses a US address with state", () => {
    expect(parseAddress("12 Maple Street\nSpringfield, IL 62701")).toMatchObject({ street: "12 Maple Street", city: "Springfield", region: "IL", postalCode: "62701" });
  });
  it("rejects text that isn't an address", () => {
    expect(parseAddress("Contact us")).toBeNull();
  });
});

describe("heuristicProfile", () => {
  it("uses JSON-LD (including @graph and FAQPage) first", () => {
    const ld = JSON.stringify({
      "@graph": [
        { "@type": "WebSite", name: "Site" },
        {
          "@type": ["Dentist"],
          name: "Maple &amp; Co Dental",
          telephone: "+1 555 0100",
          address: { streetAddress: "12 Maple St", addressLocality: "Springfield", postalCode: "62701" },
          openingHours: "Mo-Fr 09:00-17:00",
          makesOffer: [{ itemOffered: { name: "Check-up" }, price: "95", priceCurrency: "USD" }],
        },
        { "@type": "FAQPage", mainEntity: [{ name: "Parking?", acceptedAnswer: { text: "<p>Yes, free.</p>" } }] },
      ],
    });
    const p = heuristicProfile([pageData({ jsonLd: [ld, "{broken"] })], "https://maple.test/");
    expect(p.name).toBe("Maple & Co Dental");
    expect(p.category).toBe("Dentist");
    expect(p.address.city).toBe("Springfield");
    expect(p.hours.filter((h) => !h.closed)).toHaveLength(5);
    expect(p.services[0]).toMatchObject({ name: "Check-up", price: "USD 95" });
    expect(p.faqs).toEqual([{ q: "Parking?", a: "Yes, free." }]);
    expect(p.website).toBe("https://maple.test/");
  });

  it("falls back to title, meta, links and text", () => {
    const pages = [
      pageData({
        url: "https://acme.test/",
        title: "Home | Acme Plumbing",
        metaDescription: "Local plumbers.",
        tel: ["+1 555 0142"],
        mailto: ["jobs@acme.test"],
        text: "Mon-Fri 7am-7pm\nSat 8am-2pm\nSun closed",
        addresses: ["5 High St, Riverton 12345"],
      }),
      pageData({
        url: "https://acme.test/services",
        title: "Services | Acme Plumbing",
        headings: [{ level: 2, text: "Boiler repair" }, { level: 2, text: "Payment" }, { level: 2, text: "Why choose us" }],
        text: "Boiler repair\nCall-out from $89 · 1 hour\nPayment\nCards accepted",
      }),
    ];
    const p = heuristicProfile(pages, "https://acme.test/");
    expect(p.name).toBe("Acme Plumbing");
    expect(p.description).toBe("Local plumbers.");
    expect(p.phone).toBe("+1 555 0142");
    expect(p.email).toBe("jobs@acme.test");
    expect(p.address).toMatchObject({ street: "5 High St", postalCode: "12345" });
    expect(p.hours[0]).toMatchObject({ opens: "07:00", closes: "19:00" });
    expect(p.services.map((s) => s.name)).toEqual(["Boiler repair"]);
    expect(p.services[0]).toMatchObject({ price: "from $89", duration: "1 hour" });
  });
});

describe("pickUsefulLinks", () => {
  it("keeps same-site useful pages, best first", () => {
    const home = pageData({
      url: "https://a.test/",
      links: [
        { href: "/blog/post", text: "Blog" },
        { href: "https://other.test/services", text: "Services" },
        { href: "/contact", text: "Contact us" },
        { href: "/services#top", text: "Our services and prices" },
        { href: "/menu.pdf", text: "Prices" },
        { href: "/", text: "Home" },
      ],
    });
    expect(pickUsefulLinks(home)).toEqual(["https://a.test/services", "https://a.test/contact"]);
  });
});

describe("mergeProfiles", () => {
  it("prefers JSON-LD facts over the model, and the model for services", () => {
    const rules = normaliseProfile({ name: "Real Name", phone: "111", services: [{ name: "Rule svc" }], hours: [{ day: "Monday", opens: "09:00", closes: "17:00" }], website: "https://r.test/" });
    const ai = normaliseProfile({ name: "Model Name", phone: "222", services: [{ name: "AI svc" }], category: "Plumber" });
    const m = mergeProfiles(rules, ai, true);
    expect(m.name).toBe("Real Name");
    expect(m.phone).toBe("111");
    expect(m.services[0]?.name).toBe("AI svc");
    expect(m.category).toBe("Plumber");
    expect(m.hours[0]?.closed).toBe(false);
    expect(mergeProfiles(rules, ai, false).name).toBe("Model Name");
  });
});

describe("condensePages", () => {
  it("keeps within budget", () => {
    const out = condensePages([pageData({ text: "x".repeat(10000) }), pageData({ text: "y".repeat(10000) })], 2000);
    expect(out.length).toBeLessThanOrEqual(2002);
  });
});
