#!/usr/bin/env node
// End-to-end check against a running SidDesk (default http://localhost:8787).
// Usage: npm run smoke            (local, needs `npm run dev` running)
//        SMOKE_BASE=https://your-deploy node scripts/smoke.mjs
// It creates a desk, publishes it, uses every surface, then deletes the desk.

const BASE = (process.env.SMOKE_BASE || process.argv[2] || "http://localhost:8787").replace(/\/$/, "");
const DEMO = process.env.SMOKE_SITE || `${BASE}/demo/maple-street-dental/`;

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    failures.push(`${name}${detail ? `: ${detail}` : ""}`);
    console.log(`  FAIL ${name}${detail ? `  (${detail})` : ""}`);
  }
}

async function req(path, opts = {}) {
  const res = await fetch(path.startsWith("http") ? path : BASE + path, { redirect: "manual", ...opts });
  const text = await res.text();
  return { res, text, status: res.status };
}

function form(data) {
  const b = new URLSearchParams();
  for (const [k, v] of Object.entries(data)) b.append(k, String(v));
  return b;
}

const ownerHeaders = (cookie) => ({ origin: BASE, cookie, "content-type": "application/x-www-form-urlencoded" });

async function main() {
  console.log(`SidDesk smoke test against ${BASE}\n`);

  // 1. Health and public pages
  let r = await req("/healthz");
  check("healthz responds", r.status === 200 && JSON.parse(r.text).ok === true, r.text.slice(0, 100));
  r = await req("/");
  check("home page renders", r.status === 200 && r.text.includes("front desk for AI agents"));
  check("home page has CSP", /default-src 'self'/.test(r.res.headers.get("content-security-policy") || ""));
  for (const p of ["/about", "/privacy", "/assets/site.css", "/assets/logo.svg", "/assets/favicon.svg"]) {
    r = await req(p);
    check(`GET ${p}`, r.status === 200, String(r.status));
  }
  r = await req("/b/does-not-exist");
  check("unknown business is 404", r.status === 404);

  // 2. Create a desk by reading the demo website
  r = await req("/create", { method: "POST", headers: { origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: form({ url: DEMO, owner_email: "owner@example.com" }) });
  check("create desk from website", r.status === 200 && r.text.includes("private link"), String(r.status));
  const link = r.text.match(/value="(http[^"]+\/manage\/([a-z0-9-]+)#k=([A-Za-z0-9_-]+))"/);
  check("private link shown", Boolean(link));
  if (!link) throw new Error("no private link; can't continue");
  const slug = link[2];
  const token = link[3];
  console.log(`  ..   desk slug: ${slug}`);

  // 3. Sign in
  r = await req(`/manage/${slug}`);
  check("manage page asks to sign in without cookie", r.status === 200 && r.text.includes("Open your desk"));
  r = await req(`/manage/${slug}/session`, { method: "POST", headers: ownerHeaders(""), body: form({ token: "wrong" }) });
  check("wrong key refused", r.status === 403);
  r = await req(`/manage/${slug}/session`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://evil.example" }, body: form({ token }) });
  check("cross-site sign-in refused", r.status === 403);
  r = await req(`/manage/${slug}/session`, { method: "POST", headers: ownerHeaders(""), body: form({ token }) });
  const setCookie = r.res.headers.get("set-cookie") || "";
  check("sign-in sets HttpOnly SameSite=Strict cookie", r.status === 303 && /HttpOnly/i.test(setCookie) && /SameSite=Strict/i.test(setCookie), setCookie);
  const cookie = setCookie.split(";")[0];

  // 4. Check the extracted draft
  r = await req(`/manage/${slug}?tab=profile`, { headers: { cookie } });
  check("profile editor renders", r.status === 200 && r.text.includes("Save profile"));
  const extractedName = r.text.match(/name="name" type="text" value="([^"]*)"/)?.[1] ?? "";
  console.log(`  ..   extracted name: "${extractedName}"`);
  check("reader found the business name", extractedName.length > 0);
  check("reader found services", /name="svc\.0\.name" value="[^"]+"/.test(r.text));

  // 5. Save a full profile
  const profile = {
    name: "Maple Street Dental",
    tagline: "Family dentist on Maple Street",
    description: "General and family dentistry. New patients welcome.",
    category: "Dentist",
    phone: "+1 555 0100",
    email: "hello@maplestreetdental.example",
    website: "https://maplestreetdental.example",
    street: "12 Maple Street",
    city: "Springfield",
    region: "IL",
    postalCode: "62701",
    country: "US",
    areaServed: "Springfield, Chatham",
    languages: "English, Spanish",
    timezone: "America/Chicago",
    "hours.Monday.opens": "08:00", "hours.Monday.closes": "18:00",
    "hours.Tuesday.opens": "08:00", "hours.Tuesday.closes": "18:00",
    "hours.Wednesday.opens": "08:00", "hours.Wednesday.closes": "18:00",
    "hours.Thursday.opens": "08:00", "hours.Thursday.closes": "18:00",
    "hours.Friday.opens": "08:00", "hours.Friday.closes": "18:00",
    "hours.Saturday.opens": "09:00", "hours.Saturday.closes": "13:00",
    "hours.Sunday.closed": "on",
    hoursNote: "Closed on public holidays.",
    "svc.0.name": "Check-up and clean", "svc.0.price": "$95", "svc.0.duration": "45 min", "svc.0.bookable": "on",
    "svc.1.name": "Teeth whitening", "svc.1.price": "$350", "svc.1.duration": "90 min", "svc.1.bookable": "on",
    "svc.2.name": "Emergency appointment", "svc.2.price": "from $120", "svc.2.duration": "30 min",
    "faq.0.q": "Do you take new patients?", "faq.0.a": "Yes, we welcome new patients of all ages.",
    "faq.1.q": "Is there parking?", "faq.1.a": "Free parking behind the building.",
    "pol.0.title": "Cancellations", "pol.0.text": "Please give 24 hours notice.",
    acceptsBookings: "on",
    acceptsQuotes: "on",
    responseTime: "We reply within one working day",
  };
  r = await req(`/manage/${slug}/profile`, { method: "POST", headers: ownerHeaders(cookie), body: form(profile) });
  check("profile saves", r.status === 303 && (r.res.headers.get("location") || "").includes("msg=saved"), String(r.status));
  r = await req(`/manage/${slug}/profile`, { method: "POST", headers: { ...ownerHeaders(cookie), origin: "https://evil.example" }, body: form(profile) });
  check("cross-site profile save refused", r.status === 403);

  // 6. Draft is private
  r = await req(`/b/${slug}`);
  check("draft page is not public", r.status === 404);
  r = await req(`/manage/${slug}/preview`, { headers: { cookie } });
  check("owner can preview the draft", r.status === 200 && r.text.includes("Preview"));

  // 7. Publish
  r = await req(`/manage/${slug}/status`, { method: "POST", headers: ownerHeaders(cookie), body: form({ status: "live" }) });
  check("publish", r.status === 303, String(r.status));

  // 8. Public surfaces
  r = await req(`/b/${slug}`);
  check("agent page is live", r.status === 200 && r.text.includes("Maple Street Dental"));
  check("agent page has JSON-LD", r.text.includes('application/ld+json') && r.text.includes('"@type":"Dentist"'));
  check("agent page forms are WebMCP tools", r.text.includes('toolname="request_booking"') && r.text.includes('toolname="send_message"'));
  check("agent page links llms.txt", r.text.includes(`/b/${slug}/llms.txt`));
  r = await req(`/b/${slug}/llms.txt`);
  check("llms.txt", r.status === 200 && r.text.startsWith("# Maple Street Dental") && r.text.includes("Check-up and clean"));
  r = await req(`/b/${slug}/schema.json`);
  let ld = {};
  try { ld = JSON.parse(r.text); } catch {}
  check("schema.json is valid JSON-LD", r.status === 200 && ld["@type"] === "Dentist" && Array.isArray(ld.openingHoursSpecification) && ld.openingHoursSpecification.length === 6);
  r = await req(`/b/${slug}/profile.json`);
  check("profile.json", r.status === 200 && JSON.parse(r.text).profile.services.length === 3);
  r = await req(`/w/${slug}.js`);
  check("WebMCP script", r.status === 200 && r.text.includes("modelContext") && r.text.includes(`/api/b/${slug}/tools/`) && r.text.includes("request_booking"));
  r = await req(`/w/${slug}.js?forms=declarative`);
  check("WebMCP script skips request tools when forms are declarative", !r.text.includes('"request_booking"'));
  r = await req(`/sitemap.xml`);
  check("sitemap lists the desk", r.text.includes(`/b/${slug}`));

  // 9. Form request (booking)
  r = await req(`/b/${slug}/request`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form({ kind: "booking", name: "Ana Example", contact: "ana@example.com", service: "Check-up and clean", preferred_time: "Tuesday after 3pm", message: "First visit." }) });
  const ref1 = r.text.match(/<strong>([A-Z2-9]{3}-[A-Z2-9]{4})<\/strong>/)?.[1];
  check("booking via form gives a reference", r.status === 200 && Boolean(ref1), String(r.status));
  r = await req(`/b/${slug}/request`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form({ kind: "booking", name: "", contact: "nope" }) });
  check("invalid form is rejected with reasons", r.status === 422 && r.text.includes("name is required"));
  r = await req(`/b/${slug}/request`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form({ kind: "message", name: "Bot", contact: "bot@example.com", message: "hi", company_website: "http://spam.example" }) });
  check("honeypot pretends success", r.status === 200 && r.text.includes("SNT-0000"));
  r = await req(`/b/${slug}/r/${ref1}`);
  check("status page", r.status === 200 && r.text.includes("Waiting for the business"));

  // 10. Tool API
  r = await req(`/api/b/${slug}/tools`);
  const names = JSON.parse(r.text).tools.map((t) => t.name);
  check("tool list", names.includes("ask_question") && names.includes("request_quote") && names.length === 8, names.join(","));
  r = await req(`/api/b/${slug}/tools/get_opening_hours`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  check("get_opening_hours", r.status === 200 && /Monday: 08:00–18:00/.test(JSON.parse(r.text).text));
  r = await req(`/api/b/${slug}/tools/ask_question`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "Is there parking?" }) });
  check("ask_question answers from the profile", r.status === 200 && /parking/i.test(JSON.parse(r.text).text));
  r = await req(`/api/b/${slug}/tools/request_quote`, { method: "POST", headers: { "content-type": "application/json", "x-siddesk-channel": "webmcp" }, body: JSON.stringify({ name: "Ben Example", contact: "+1 555 0199", details: "Quote for whitening for two people", service: "Teeth whitening" }) });
  const quote = JSON.parse(r.text);
  check("request_quote via API", r.status === 200 && quote.data?.reference, r.text.slice(0, 200));
  r = await req(`/api/b/${slug}/tools/request_booking`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "X" }) });
  check("invalid tool call is 422 with reasons", r.status === 422 && JSON.parse(r.text).isError === true);
  r = await req(`/api/b/${slug}/tools/request_booking`, { method: "OPTIONS", headers: { origin: "https://someone.example", "access-control-request-method": "POST" } });
  check("CORS preflight", r.status === 204 && r.res.headers.get("access-control-allow-origin") === "*");
  r = await req(`/api/b/${slug}/tools/check_request_status`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reference: ref1 }) });
  check("check_request_status", r.status === 200 && JSON.parse(r.text).data.status === "new");

  // 11. MCP
  const rpc = async (body, extra = {}) => req(`/mcp/${slug}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...extra }, body: JSON.stringify(body) });
  r = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } } });
  const init = JSON.parse(r.text);
  check("MCP initialize", r.status === 200 && init.result?.protocolVersion === "2025-06-18" && init.result?.capabilities?.tools);
  r = await rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
  check("MCP notification gets 202", r.status === 202);
  r = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  check("MCP tools/list", JSON.parse(r.text).result?.tools?.length === 8);
  r = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_services", arguments: {} } });
  check("MCP tools/call list_services", JSON.parse(r.text).result?.content?.[0]?.text.includes("Teeth whitening"));
  r = await rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "send_message", arguments: { name: "Cy Example", contact: "cy@example.com", message: "URGENT: severe pain since this morning, can you fit me in today?" } } });
  const sent = JSON.parse(r.text);
  check("MCP send_message", sent.result?.isError === false && /Reference/.test(sent.result.content[0].text), r.text.slice(0, 200));
  r = await rpc({ jsonrpc: "2.0", id: 5, method: "nope" });
  check("MCP unknown method error", JSON.parse(r.text).error?.code === -32601);
  r = await req(`/mcp/${slug}`);
  check("MCP GET is 405", r.status === 405);

  // 12. Inbox
  r = await req(`/manage/${slug}?tab=inbox`, { headers: { cookie } });
  check("inbox shows requests", r.status === 200 && r.text.includes("Ana Example") && r.text.includes("Ben Example") && r.text.includes("Cy Example"));
  check("urgent message marked urgent", /class="req new urgent"/.test(r.text));
  check("honeypot request not saved", !r.text.includes("Bot"));
  const reqId = r.text.match(/action="\/manage\/[a-z0-9-]+\/requests\/([0-9a-f-]{36})"/)?.[1];
  r = await req(`/manage/${slug}/requests/${reqId}`, { method: "POST", headers: ownerHeaders(cookie), body: form({ status: "replied" }) });
  check("mark request replied", r.status === 303);

  // 13. Rate limit: 3 saved so far from this IP (honeypot not saved); 5 per hour allowed
  let limited = false;
  for (let i = 0; i < 4; i++) {
    r = await req(`/api/b/${slug}/tools/send_message`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Rate Test", contact: "rate@example.com", message: `test ${i}` }) });
    if (r.status === 422 && /Too many requests/.test(r.text)) limited = true;
  }
  check("per-visitor rate limit kicks in", limited);

  // 14. Unpublish, then delete
  r = await req(`/manage/${slug}/status`, { method: "POST", headers: ownerHeaders(cookie), body: form({ status: "draft" }) });
  r = await req(`/b/${slug}`);
  check("unpublished page is gone", r.status === 404);
  r = await req(`/mcp/${slug}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  check("unpublished MCP is gone", r.status === 404);
  r = await req(`/manage/${slug}/delete`, { method: "POST", headers: ownerHeaders(cookie), body: form({ confirm: "wrong" }) });
  check("delete needs confirmation", r.status === 303 && (r.res.headers.get("location") || "").includes("msg=confirm"));
  r = await req(`/manage/${slug}/delete`, { method: "POST", headers: ownerHeaders(cookie), body: form({ confirm: slug }) });
  check("delete desk", r.status === 200 && r.text.includes("Desk deleted"));
  r = await req(`/manage/${slug}`, { headers: { cookie } });
  check("deleted desk is gone", r.status === 404);

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) {
    console.log(failures.map((f) => ` - ${f}`).join("\n"));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
