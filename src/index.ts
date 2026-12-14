// SidDesk: a front desk for AI agents. Cloudflare Worker entry point and router.

import { aiAvailable } from "./lib/ai";
import {
  countNew,
  createDesk,
  deleteDesk,
  getDeskBySlug,
  getRequestByRef,
  listRequests,
  pruneHits,
  rotateToken,
  saveProfile,
  setOwnerEmail,
  setStatus,
  updateRequest,
  type Desk,
  type RequestStatus,
} from "./lib/db";
import { VERSION, type Env } from "./lib/env";
import { extractProfile, FetchError } from "./lib/extract";
import { errorPage, html, json, notFound, page, redirect, siteFooter, siteHeader } from "./lib/html";
import { validateRequest } from "./lib/intake";
import { alertsConfigured } from "./lib/notify";
import { clean, cleanEmail, cleanUrl, emptyProfile, publishProblems, type Profile } from "./lib/profile";
import { ipHash, parseCookies, rateLimit, safeEqual, sameOrigin, sha256Hex, verifyTurnstile } from "./lib/security";
import { backendFor, submitRequest, type Ctx } from "./lib/service";
import { runTool, toolDefs } from "./lib/tools";
import { profileFromForm } from "./owner/form";
import {
  aboutPage,
  createdPage,
  homePage,
  inboxTab,
  installTab,
  newLinkPage,
  privacyPage,
  profileTab,
  settingsTab,
  signInPage,
} from "./owner/pages";
import { agentPage, confirmationPage, llmsTxt, schemaOrg, statusPage, webmcpScript } from "./surfaces/agent";
import { mcpHttp } from "./surfaces/mcp";

const API_CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-siddesk-channel",
  "access-control-max-age": "86400",
};

const FLASH: Record<string, string> = {
  saved: "Profile saved.",
  published: "Your desk is live. Assistants can now find it.",
  unpublished: "Your desk is a draft again. Its public page, script and MCP endpoint are switched off.",
  settings: "Settings saved.",
  bademail: "That email address doesn't look right, so it wasn't saved.",
  confirm: "To delete the desk, type its name exactly as shown.",
  updated: "Request updated.",
  needs: "Add the missing details below, save, then publish.",
  savedneeds: "Saved. Your desk is live, but assistants are missing some basics:",
};

const MAX_FORM_BYTES = 100_000;

function cookieName(slug: string): string {
  return `sdk_${slug}`;
}

function sessionCookie(req: Request, slug: string, token: string | null): string {
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  const base = `${cookieName(slug)}=${token ? encodeURIComponent(token) : ""}; Path=/manage/${slug}; HttpOnly; SameSite=Strict${secure}`;
  return token ? `${base}; Max-Age=31536000` : `${base}; Max-Age=0`;
}

async function isOwner(req: Request, desk: Desk): Promise<boolean> {
  const token = parseCookies(req)[cookieName(desk.slug)];
  if (!token) return false;
  return safeEqual(await sha256Hex(token), desk.adminTokenHash);
}

async function readForm(req: Request): Promise<FormData | null> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_FORM_BYTES) return null;
  try {
    return await req.formData();
  } catch {
    return null;
  }
}

function makeCtx(req: Request, env: Env, ctx: ExecutionContext, ip: string): Ctx {
  return { env, origin: new URL(req.url).origin, ipHash: ip, waitUntil: (p) => ctx.waitUntil(p) };
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function apiError(message: string, status: number): Response {
  return json({ text: message, isError: true }, status, API_CORS);
}

// ---------------------------------------------------------------- public: home + create

async function handleCreate(req: Request, env: Env): Promise<Response> {
  const form = await readForm(req);
  if (!form) return errorPage(400, "Something went wrong", "The form couldn't be read. Please try again.");
  const ip = await ipHash(req, env);
  const urlRaw = String(form.get("url") ?? "");
  const nameRaw = clean(form.get("name"), 120);
  const aiOn = aiAvailable(env);

  if (!(await rateLimit(env, `create:${ip}`, 10, 3600))) {
    return homePage({ turnstileKey: env.TURNSTILE_SITE_KEY, aiOn, url: urlRaw, name: nameRaw, error: "Too many desks set up from this connection in the last hour. Please try again later." });
  }
  if (!(await verifyTurnstile(env, form.get("cf-turnstile-response") as string | null, req.headers.get("cf-connecting-ip")))) {
    return homePage({ turnstileKey: env.TURNSTILE_SITE_KEY, aiOn, url: urlRaw, name: nameRaw, error: "Please complete the check below and try again." });
  }

  const blank = form.get("blank") === "1";
  const url = cleanUrl(urlRaw);
  if (!blank && urlRaw.trim() && !url) {
    return homePage({ turnstileKey: env.TURNSTILE_SITE_KEY, aiOn, url: urlRaw, name: nameRaw, error: "That doesn't look like a website address. Try something like yourbusiness.com." });
  }

  let profile: Profile = emptyProfile();
  let pagesRead: string[] = [];
  let usedAi = false;
  let fetchError: string | undefined;
  if (!blank && url) {
    try {
      const r = await extractProfile(env, url);
      profile = r.profile;
      pagesRead = r.pagesRead;
      usedAi = r.usedAi;
    } catch (e) {
      fetchError = e instanceof FetchError ? e.message : "SidDesk couldn't read that website.";
      if (!(e instanceof FetchError)) console.error("extract failed", e);
      profile = { ...emptyProfile(), website: url };
    }
  }
  if (nameRaw && !profile.name) profile = { ...profile, name: nameRaw };
  const ownerEmail = cleanEmail(form.get("owner_email")) || null;
  const { desk, token } = await createDesk(env, profile, { ownerEmail, sourceUrl: url || null });
  return createdPage(desk, token, new URL(req.url).origin, { pagesRead, usedAi, fetchError });
}

// ---------------------------------------------------------------- owner: /manage/:slug/...

async function handleManage(req: Request, env: Env, desk: Desk, rest: string[], url: URL): Promise<Response> {
  const method = req.method === "HEAD" ? "GET" : req.method;
  const action = rest[0] ?? "";
  const origin = url.origin;

  // Sign in with the private key (posted by the sign-in form or the created page).
  if (action === "session" && method === "POST") {
    if (!sameOrigin(req)) return errorPage(403, "Not allowed", "This form has to be sent from SidDesk itself.");
    const ip = await ipHash(req, env);
    if (!(await rateLimit(env, `signin:${ip}`, 20, 3600))) return signInPage(desk.slug, "Too many attempts. Try again in an hour.");
    const form = await readForm(req);
    const token = String(form?.get("token") ?? "").trim();
    if (!token || !safeEqual(await sha256Hex(token), desk.adminTokenHash)) {
      const res = signInPage(desk.slug, "That key doesn't match this desk. Check you copied the whole private link.");
      return new Response(res.body, { status: 403, headers: res.headers });
    }
    return redirect(`/manage/${desk.slug}`, 303, { "set-cookie": sessionCookie(req, desk.slug, token) });
  }

  const owner = await isOwner(req, desk);
  if (!owner) {
    if (method === "GET" && action === "") return signInPage(desk.slug);
    if (method === "GET") return redirect(`/manage/${desk.slug}`, 303);
    return errorPage(403, "Signed out", "Open your desk with your private link first.");
  }
  if (method === "POST" && !sameOrigin(req)) return errorPage(403, "Not allowed", "This form has to be sent from SidDesk itself.");

  const flash = FLASH[url.searchParams.get("msg") ?? ""] ?? null;

  if (method === "GET" && action === "") {
    const tab = url.searchParams.get("tab") ?? "inbox";
    const newCount = await countNew(env, desk);
    if (tab === "profile") {
      const msg = url.searchParams.get("msg");
      const problems = msg === "needs" || msg === "savedneeds" ? publishProblems(desk.profile) : [];
      return profileTab(desk, newCount, flash, problems);
    }
    if (tab === "install") return installTab(desk, origin, newCount, flash, JSON.stringify(schemaOrg(desk.profile, `${origin}/b/${desk.slug}`), null, 2).replace(/</g, "\\u003c"));
    if (tab === "settings") return settingsTab(desk, newCount, flash, alertsConfigured(env));
    const show = url.searchParams.get("show");
    const filter = show === "all" || show === "spam" ? show : "open";
    return inboxTab(desk, await listRequests(env, desk, filter), filter, newCount, flash);
  }

  if (method === "GET" && action === "preview") return agentPage(desk, origin, { preview: true });

  if (method !== "POST") return errorPage(405, "Not allowed", "That doesn't work here.");

  switch (action) {
    case "profile": {
      const form = await readForm(req);
      if (!form) return errorPage(400, "Too big", "That form was too large to save.");
      const profile = profileFromForm(form);
      await saveProfile(env, desk, profile);
      const needs = desk.status === "live" && publishProblems(profile).length > 0;
      return redirect(`/manage/${desk.slug}?tab=profile&msg=${needs ? "savedneeds" : "saved"}`);
    }
    case "status": {
      const form = await readForm(req);
      const want = form?.get("status") === "live" ? "live" : "draft";
      if (want === "live") {
        if (publishProblems(desk.profile).length) return redirect(`/manage/${desk.slug}?tab=profile&msg=needs`);
      }
      await setStatus(env, desk, want);
      return redirect(`/manage/${desk.slug}?msg=${want === "live" ? "published" : "unpublished"}&tab=${want === "live" ? "install" : "inbox"}`);
    }
    case "requests": {
      const id = rest[1] ?? "";
      const form = await readForm(req);
      const status = String(form?.get("status") ?? "") as RequestStatus;
      if (!["new", "replied", "closed", "spam"].includes(status) || !/^[0-9a-f-]{36}$/.test(id)) return errorPage(400, "Something went wrong", "That change couldn't be made.");
      await updateRequest(env, desk, id, { status });
      return redirect(`/manage/${desk.slug}?tab=inbox&msg=updated`);
    }
    case "settings": {
      const form = await readForm(req);
      const raw = String(form?.get("owner_email") ?? "").trim();
      const email = cleanEmail(raw);
      if (raw && !email) return redirect(`/manage/${desk.slug}?tab=settings&msg=bademail`);
      await setOwnerEmail(env, desk, email || null);
      return redirect(`/manage/${desk.slug}?tab=settings&msg=settings`);
    }
    case "rotate": {
      const token = await rotateToken(env, desk);
      const res = newLinkPage(desk, token, origin);
      res.headers.append("set-cookie", sessionCookie(req, desk.slug, token));
      return res;
    }
    case "signout":
      return redirect("/", 303, { "set-cookie": sessionCookie(req, desk.slug, null) });
    case "delete": {
      const form = await readForm(req);
      if (String(form?.get("confirm") ?? "").trim() !== desk.slug) return redirect(`/manage/${desk.slug}?tab=settings&msg=confirm`);
      await deleteDesk(env, desk);
      const res = page({
        title: "Desk deleted · SidDesk",
        noindex: true,
        body: html`${siteHeader()}<main class="narrow"><h1>Desk deleted</h1><p>Your profile, page and every request have been deleted.</p><p><a href="/">Back to SidDesk</a></p></main>${siteFooter()}`,
      });
      res.headers.append("set-cookie", sessionCookie(req, desk.slug, null));
      return res;
    }
  }
  return notFound();
}

// ---------------------------------------------------------------- public: /b/:slug/...

async function handleBusiness(req: Request, env: Env, ctx: ExecutionContext, desk: Desk, rest: string[], url: URL): Promise<Response> {
  const method = req.method === "HEAD" ? "GET" : req.method;
  const origin = url.origin;
  const sub = rest[0] ?? "";
  const pageUrl = `${origin}/b/${desk.slug}`;
  const publicHeaders = { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" };

  if (method === "GET" && sub === "") return agentPage(desk, origin);
  if (method === "GET" && sub === "llms.txt") {
    return new Response(llmsTxt(desk, origin), { headers: { "content-type": "text/plain; charset=utf-8", ...publicHeaders } });
  }
  if (method === "GET" && sub === "schema.json") {
    return new Response(JSON.stringify(schemaOrg(desk.profile, pageUrl), null, 2), { headers: { "content-type": "application/ld+json; charset=utf-8", ...publicHeaders } });
  }
  if (method === "GET" && sub === "profile.json") {
    return json(
      {
        profile: desk.profile,
        links: { page: pageUrl, llms: `${pageUrl}/llms.txt`, schema: `${pageUrl}/schema.json`, mcp: `${origin}/mcp/${desk.slug}`, webmcp: `${origin}/w/${desk.slug}.js`, tools: `${origin}/api/b/${desk.slug}/tools` },
        updatedAt: new Date(desk.updatedAt * 1000).toISOString(),
      },
      200,
      publicHeaders,
    );
  }
  if (method === "GET" && sub === "r" && rest[1]) {
    const ref = safeDecode(rest[1]).slice(0, 12);
    const r = await getRequestByRef(env, desk, ref);
    return statusPage(desk, r?.ref ?? ref, r?.status ?? null);
  }
  if (method === "POST" && sub === "request") {
    const form = await readForm(req);
    if (!form) return errorPage(400, "Something went wrong", "The form couldn't be read. Please try again.");
    const kind = String(form.get("kind") ?? "");
    // Honeypot: bots fill every field. Pretend it worked and save nothing.
    if (String(form.get("company_website") ?? "").trim()) return confirmationPage(desk, "SNT-0000", kind);
    const fields: Record<string, unknown> = {};
    for (const [k, v] of form.entries()) if (typeof v === "string") fields[k] = v;
    const v = validateRequest(fields);
    if (!v.ok) {
      return page({
        title: `Check the form · ${desk.profile.name}`,
        status: 422,
        noindex: true,
        body: html`<main class="narrow agent-page"><h1>Please check the form</h1><ul class="error">${v.errors.map((e) => html`<li>${e}</li>`)}</ul><p><a href="/b/${desk.slug}#${kind === "booking" ? "book" : kind === "quote" ? "quote" : "message"}">Go back to the form</a></p></main>${siteFooter()}`,
      });
    }
    const r = await submitRequest(makeCtx(req, env, ctx, await ipHash(req, env)), desk, v.value, "page");
    if (!r.ok) return errorPage(429, "Not sent", r.error);
    return confirmationPage(desk, r.ref, v.value.kind);
  }
  return notFound();
}

// ---------------------------------------------------------------- public: tool API

async function handleToolApi(req: Request, env: Env, ctx: ExecutionContext, desk: Desk, rest: string[]): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: API_CORS });
  if (rest[0] !== "tools") return apiError("Not found.", 404);
  const name = rest[1];
  if (!name) {
    if (req.method !== "GET" && req.method !== "HEAD") return apiError("Use GET to list tools.", 405);
    return json({ tools: toolDefs(desk.profile) }, 200, API_CORS);
  }
  if (req.method !== "POST") return apiError("Use POST to call a tool.", 405);
  if (Number(req.headers.get("content-length") ?? "0") > 32_000) return apiError("Request too large.", 413);
  let args: Record<string, unknown> = {};
  try {
    const text = await req.text();
    if (text.length > 32_000) return apiError("Request too large.", 413);
    const parsed = text.trim() ? JSON.parse(text) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return apiError("Send a JSON object with the tool's arguments.", 400);
    args = parsed;
  } catch {
    return apiError("The body must be JSON.", 400);
  }
  const channel = req.headers.get("x-siddesk-channel") === "webmcp" ? "webmcp" : "api";
  const c = makeCtx(req, env, ctx, await ipHash(req, env));
  const r = await runTool(desk.profile, backendFor(c, desk, channel), name, args);
  return json(r, r.isError ? (toolDefs(desk.profile).some((t) => t.name === name) ? 422 : 404) : 200, API_CORS);
}

// ---------------------------------------------------------------- sitemap

async function sitemap(env: Env, origin: string): Promise<Response> {
  const { results } = await env.DB.prepare("SELECT slug, updated_at FROM desks WHERE status = 'live' ORDER BY updated_at DESC LIMIT 5000").all<{ slug: string; updated_at: number }>();
  const urls = results
    .map((r) => `<url><loc>${origin}/b/${r.slug}</loc><lastmod>${new Date(r.updated_at * 1000).toISOString().slice(0, 10)}</lastmod></url>`)
    .join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/</loc></url>${urls}</urlset>`, {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}

// ---------------------------------------------------------------- router

async function route(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const method = req.method === "HEAD" ? "GET" : req.method;
  const parts = url.pathname.split("/").filter(Boolean);
  const [head, slugRaw, ...rest] = parts;
  const slug = (slugRaw ?? "").toLowerCase();

  if (parts.length === 0) {
    if (method === "GET") return homePage({ turnstileKey: env.TURNSTILE_SITE_KEY, aiOn: aiAvailable(env) });
    return errorPage(405, "Not allowed", "That doesn't work here.");
  }

  switch (head) {
    case "create":
      if (method !== "POST") return redirect("/", 303);
      return handleCreate(req, env);
    case "about":
      return method === "GET" && !slugRaw ? aboutPage() : notFound();
    case "privacy":
      return method === "GET" && !slugRaw ? privacyPage() : notFound();
    case "healthz":
      return json({ ok: true, name: "siddesk", version: VERSION, ai: aiAvailable(env), alerts: alertsConfigured(env) }, 200, { "cache-control": "no-store" });
    case "sitemap.xml":
      return sitemap(env, url.origin);
    case "manage": {
      const desk = slug ? await getDeskBySlug(env, slug) : null;
      if (!desk) return notFound("There's no desk at this address. Check your private link.");
      return handleManage(req, env, desk, rest, url);
    }
    case "b": {
      const desk = slug ? await getDeskBySlug(env, slug) : null;
      if (!desk || desk.status !== "live") return notFound("This business page isn't published.");
      return handleBusiness(req, env, ctx, desk, rest, url);
    }
    case "w": {
      const m = (slugRaw ?? "").match(/^([a-z0-9-]{1,60})\.js$/);
      if (!m || method !== "GET") return notFound();
      const desk = await getDeskBySlug(env, m[1]!);
      const headers = {
        "content-type": "application/javascript; charset=utf-8",
        "cache-control": "public, max-age=300",
        "access-control-allow-origin": "*",
        "cross-origin-resource-policy": "cross-origin",
        "x-content-type-options": "nosniff",
      };
      if (!desk || desk.status !== "live") return new Response("/* SidDesk: this desk isn't published. */\n", { headers });
      return new Response(webmcpScript(desk, url.origin, url.searchParams.get("forms") === "declarative"), { headers });
    }
    case "api": {
      if (slugRaw !== "b" || !rest[0]) return apiError("Not found.", 404);
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: API_CORS });
      const desk = await getDeskBySlug(env, rest[0].toLowerCase());
      if (!desk || desk.status !== "live") return apiError("This business isn't published.", 404);
      return handleToolApi(req, env, ctx, desk, rest.slice(1));
    }
    case "mcp": {
      if (req.method === "OPTIONS") return mcpHttp(req, slug, emptyProfile(), null as never);
      const desk = slug ? await getDeskBySlug(env, slug) : null;
      if (!desk || desk.status !== "live") {
        return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "This business isn't published." } }, 404, { "access-control-allow-origin": "*" });
      }
      const c = makeCtx(req, env, ctx, await ipHash(req, env));
      return mcpHttp(req, desk.slug, desk.profile, backendFor(c, desk, "mcp"));
    }
  }
  return notFound();
}

export default {
  async fetch(req, env, ctx): Promise<Response> {
    try {
      return await route(req, env, ctx);
    } catch (e) {
      console.error("unhandled", e);
      const path = new URL(req.url).pathname;
      if (path.startsWith("/api/") || path.startsWith("/mcp/")) return json({ text: "Something went wrong on our side.", isError: true }, 500, { "access-control-allow-origin": "*" });
      return errorPage(500, "Something went wrong", "SidDesk hit an error. Please try again in a moment.");
    }
  },
  async scheduled(_controller, env, ctx): Promise<void> {
    ctx.waitUntil(pruneHits(env));
  },
} satisfies ExportedHandler<Env>;
