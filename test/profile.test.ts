import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanEmail, cleanUrl, emptyProfile, normaliseProfile, normaliseTime, openNow, publishProblems } from "../src/lib/profile";
import { freezeTime, sampleProfile } from "./helpers";

afterEach(() => vi.useRealTimers());

describe("normaliseTime", () => {
  it.each([
    ["9am", "09:00"],
    ["9:30am", "09:30"],
    ["5:30pm", "17:30"],
    ["17:30", "17:30"],
    ["12am", "00:00"],
    ["12pm", "12:00"],
    ["9.15", "09:15"],
    ["24:00", "24:00"],
  ])("%s -> %s", (input, out) => expect(normaliseTime(input)).toBe(out));

  it.each(["25:00", "13pm", "noon", "", "9:75"])("rejects %s", (input) => expect(normaliseTime(input)).toBe(""));
});

describe("normaliseProfile", () => {
  it("turns junk into an empty profile", () => {
    expect(normaliseProfile(null)).toEqual(emptyProfile());
    expect(normaliseProfile("x")).toEqual(emptyProfile());
  });

  it("falls back for bad timezone and category", () => {
    const p = normaliseProfile({ timezone: "Mars/Base", category: "Spaceport" });
    expect(p.timezone).toBe("UTC");
    expect(p.category).toBe("LocalBusiness");
  });

  it("trims, strips control characters and enforces limits", () => {
    const p = normaliseProfile({ name: `  A\u0007cme   Co  ${"x".repeat(300)}` });
    expect(p.name.startsWith("Acme Co")).toBe(true);
    expect(p.name.length).toBeLessThanOrEqual(120);
  });

  it("dedupes lists case-insensitively and splits strings", () => {
    expect(normaliseProfile({ areaServed: "Leeds, leeds; York" }).areaServed).toEqual(["Leeds", "York"]);
  });

  it("marks days with missing times as closed and drops empty rows", () => {
    const p = normaliseProfile({
      hours: [{ day: "Mon", opens: "9am", closes: "" }, { day: "tuesday", opens: "9am", closes: "5pm" }],
      services: [{ name: "" }, { name: "Cut", price: 20 }],
      faqs: [{ question: "Q?", answer: "A." }, { q: "No answer" }],
    });
    expect(p.hours[0]).toEqual({ day: "Monday", closed: true, opens: "", closes: "" });
    expect(p.hours[1]).toEqual({ day: "Tuesday", closed: false, opens: "09:00", closes: "17:00" });
    expect(p.services).toEqual([{ name: "Cut", description: "", price: "20", duration: "", bookable: true }]);
    expect(p.faqs).toEqual([{ q: "Q?", a: "A." }]);
  });
});

describe("cleanUrl / cleanEmail", () => {
  it("adds https and rejects non-web schemes", () => {
    expect(cleanUrl("example.com")).toBe("https://example.com/");
    expect(cleanUrl("javascript:alert(1)")).toBe("");
    expect(cleanUrl("nodot")).toBe("");
  });
  it("validates email", () => {
    expect(cleanEmail(" Hi@Example.COM ")).toBe("hi@example.com");
    expect(cleanEmail("not an email")).toBe("");
    expect(cleanEmail("a<b>@x.com")).toBe("");
  });
});

describe("publishProblems", () => {
  it("is empty for a complete profile", () => expect(publishProblems(sampleProfile())).toEqual([]));
  it("lists what's missing", () => expect(publishProblems(emptyProfile())).toHaveLength(4));
});

describe("openNow", () => {
  it("is open on a weekday during hours (London time)", () => {
    freezeTime("2026-12-14T10:00:00Z"); // Monday 10:00 GMT
    expect(openNow(sampleProfile())).toEqual({ open: true, localTime: "10:00", day: "Monday" });
  });
  it("is closed on Sunday", () => {
    freezeTime("2026-12-13T12:00:00Z");
    expect(openNow(sampleProfile())?.open).toBe(false);
  });
  it("respects the business timezone", () => {
    freezeTime("2026-12-14T15:00:00Z"); // 10:00 in New York
    const p = sampleProfile({ timezone: "America/New_York" });
    expect(openNow(p)).toMatchObject({ open: true, localTime: "10:00" });
  });
  it("handles hours that run past midnight", () => {
    const p = normaliseProfile({ timezone: "UTC", hours: [{ day: "Friday", opens: "18:00", closes: "02:00" }] });
    freezeTime("2026-12-19T01:00:00Z"); // Saturday 01:00
    expect(openNow(p)?.open).toBe(true);
    freezeTime("2026-12-19T03:00:00Z");
    expect(openNow(p)?.open).toBe(false);
  });
  it("returns null with no hours", () => expect(openNow(emptyProfile())).toBeNull());
});
