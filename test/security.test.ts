import { describe, expect, it } from "vitest";
import { parseJsonObject } from "../src/lib/ai";
import { isValidSlug, slugify } from "../src/lib/db";
import { esc, html, jsonForScript, raw } from "../src/lib/html";
import { base64url, isFetchableUrl, newRef, safeEqual, sha256Hex } from "../src/lib/security";
import { profileFromForm } from "../src/owner/form";

describe("html", () => {
  it("escapes interpolations but not raw", () => {
    expect(esc(`<a href="x">'&`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
    expect(html`<p>${"<b>"}${raw("<i>")}${["<u>", raw("<s>")]}${null}${false}</p>`.html).toBe("<p>&lt;b&gt;<i>&lt;u&gt;<s></p>");
  });
  it("can't break out of a script tag", () => {
    expect(jsonForScript({ a: "</script><script>" })).not.toContain("<");
  });
});

describe("isFetchableUrl", () => {
  it.each([
    ["https://example.com/", true],
    ["http://example.com:80/", true],
    ["http://localhost/", false],
    ["http://localhost./", false],
    ["http://127.0.0.1/", false],
    ["http://2130706433/", false],
    ["http://10.0.0.1/", false],
    ["http://192.168.1.1/", false],
    ["http://169.254.169.254/", false],
    ["http://[::1]/", false],
    ["https://user:pw@example.com/", false],
    ["https://example.com:8443/", false],
    ["ftp://example.com/", false],
    ["http://intranet/", false],
  ])("%s -> %s", (u, ok) => expect(isFetchableUrl(u)).toBe(ok));
  it("allows local only when asked", () => expect(isFetchableUrl("http://localhost:8787/", true)).toBe(true));
});

describe("tokens and hashes", () => {
  it("makes readable references", () => {
    for (let i = 0; i < 50; i++) expect(newRef()).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{3}-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$/);
  });
  it("hashes and compares", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "ab")).toBe(false);
    expect(base64url(new Uint8Array([251, 255, 0]))).toBe("-_8A");
  });
});

describe("slugs", () => {
  it("slugifies names", () => {
    expect(slugify("Café Déjà Vu & Co.")).toBe("cafe-deja-vu-and-co");
    expect(slugify("!!")).toBe("");
  });
  it("rejects reserved and malformed slugs", () => {
    expect(isValidSlug("maple-dental")).toBe(true);
    expect(isValidSlug("admin")).toBe(false);
    expect(isValidSlug("-bad")).toBe(false);
  });
});

describe("parseJsonObject", () => {
  it("finds JSON in model replies", () => {
    expect(parseJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonObject('Sure! {"a":"}{","b":{"c":2}} done')).toEqual({ a: "}{", b: { c: 2 } });
    expect(parseJsonObject("no json")).toBeNull();
    expect(parseJsonObject("[1,2]")).toBeNull();
    expect(parseJsonObject(null)).toBeNull();
  });
});

describe("profileFromForm", () => {
  it("reads rows, checkboxes and removals", () => {
    const f = new URLSearchParams({
      name: "Acme",
      timezone: "Europe/London",
      "hours.Monday.opens": "09:00",
      "hours.Monday.closes": "17:00",
      "hours.Tuesday.opens": "09:00",
      "hours.Tuesday.closes": "17:00",
      "hours.Tuesday.closed": "on",
      "svc.0.name": "Keep",
      "svc.0.bookable": "on",
      "svc.1.name": "Drop",
      "svc.1.remove": "on",
      "svc.2.name": "No booking",
      "faq.0.q": "Q",
      "faq.0.a": "A",
      acceptsBookings: "on",
      areaServed: "Leeds, York",
    });
    const p = profileFromForm(f);
    expect(p.name).toBe("Acme");
    expect(p.hours[0]?.closed).toBe(false);
    expect(p.hours[1]?.closed).toBe(true);
    expect(p.services.map((s) => [s.name, s.bookable])).toEqual([["Keep", true], ["No booking", false]]);
    expect(p.faqs).toEqual([{ q: "Q", a: "A" }]);
    expect(p.acceptsBookings).toBe(true);
    expect(p.acceptsQuotes).toBe(false);
    expect(p.areaServed).toEqual(["Leeds", "York"]);
  });
});
