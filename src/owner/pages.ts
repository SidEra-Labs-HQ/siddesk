// Owner-facing pages: home, sign-up result, the desk dashboard (inbox, profile, install, settings).

import type { Desk, DeskRequest } from "../lib/db";
import { html, page, raw, siteFooter, siteHeader, type Raw } from "../lib/html";
import { kindLabel } from "../lib/intake";
import { CATEGORIES, DAYS, publishProblems, type Profile } from "../lib/profile";

export function homePage(opts: { turnstileKey?: string; error?: string; url?: string; name?: string; aiOn: boolean }): Response {
  return page({
    title: "SidDesk · A front desk for AI agents",
    description: "Make your small business bookable by ChatGPT, Claude and Gemini. Free and open source.",
    turnstile: Boolean(opts.turnstileKey),
    body: html`${siteHeader(html`<a href="/about">How it works</a>`)}
<main>
  <section class="hero">
    <div class="hero-copy">
      <p class="eyebrow">Free · open source · no code</p>
      <h1>A front desk for AI agents</h1>
      <p class="lede">People now ask ChatGPT, Claude or Gemini to “book me a haircut on Thursday” or “get me a quote for a new boiler”. If the assistant can't work out your website, it quietly picks someone else. SidDesk gives assistants a clear way to book, ask for a quote or ask a question, and sends every request to one inbox.</p>
    </div>
    <form class="card start" method="post" action="/create">
      <h2>Set up your desk</h2>
      ${opts.error ? html`<p class="error" role="alert">${opts.error}</p>` : ""}
      <div class="field">
        <label for="url">Your website address</label>
        <span class="hint" id="url-hint">SidDesk reads it${opts.aiOn ? " with a free AI model" : ""} and fills in your details. You check everything before it goes live.</span>
        <input id="url" name="url" type="text" inputmode="url" placeholder="yourbusiness.com" value="${opts.url ?? ""}" aria-describedby="url-hint" autocomplete="url">
      </div>
      <div class="field">
        <label for="biz_name">Business name <span class="optional">(optional)</span></label>
        <span class="hint" id="biz-hint">Used if your website doesn't say, and for your page's address.</span>
        <input id="biz_name" name="name" type="text" value="${opts.name ?? ""}" aria-describedby="biz-hint" autocomplete="organization" maxlength="120">
      </div>
      <div class="field">
        <label for="owner_email">Email for new-request alerts <span class="optional">(optional)</span></label>
        <input id="owner_email" name="owner_email" type="email" autocomplete="email">
      </div>
      ${opts.turnstileKey ? html`<div class="cf-turnstile" data-sitekey="${opts.turnstileKey}"></div>` : ""}
      <button type="submit">Read my website</button>
      <button type="submit" name="blank" value="1" class="secondary">No website? Start from a blank profile</button>
    </form>
  </section>
  <section class="steps">
    <h2>What you get</h2>
    <ol class="grid">
      <li><h3>An agent-friendly page</h3><p>Your services, prices, hours and policies, with plain booking, quote and message forms that any AI assistant can fill in today.</p></li>
      <li><h3>One line for your own site</h3><p>A script tag that adds WebMCP actions to the site you already have (Squarespace, WordPress, custom), so assistants in Chrome can act directly.</p></li>
      <li><h3>Connect to Claude and ChatGPT</h3><p>Your own MCP endpoint, an <code>llms.txt</code> and schema.org data, all generated from one profile you control.</p></li>
      <li><h3>One inbox</h3><p>Every request lands in one place, sorted by urgency, with spam filtered out. Nothing is ever booked or charged without you.</p></li>
    </ol>
  </section>
</main>
${siteFooter()}`,
  });
}

export function aboutPage(): Response {
  return page({
    title: "How SidDesk works",
    body: html`${siteHeader()}
<main class="narrow prose">
  <h1>How SidDesk works</h1>
  <p>SidDesk keeps one profile for your business: what you do, services and prices, opening hours, contact details, FAQs and policies. Everything AI assistants see is generated from that profile, so it never goes out of date in one place and not another.</p>
  <h2>What assistants can do</h2>
  <ul>
    <li>Read your details, services, prices and opening hours, and ask questions that your profile answers.</li>
    <li>Send you a <strong>booking request</strong>, a <strong>quote request</strong> or a <strong>message</strong> on behalf of a customer.</li>
    <li>Check the status of a request they sent.</li>
  </ul>
  <p>They can't confirm a booking, take a payment or change anything. You reply to every request yourself.</p>
  <h2>Where assistants find it</h2>
  <ul>
    <li><strong>Your SidDesk page</strong>: plain HTML that works with every browsing assistant today, plus schema.org data search engines and assistants read.</li>
    <li><strong>WebMCP</strong>: a new browser standard (in Chrome's origin trial) that lets a site offer named actions to assistants. Add one script tag to your own site, or use the forms on your SidDesk page, which declare themselves as WebMCP tools.</li>
    <li><strong>MCP</strong>: the protocol Claude, ChatGPT and other assistants use for connectors. Your desk has its own endpoint.</li>
    <li><strong>llms.txt</strong>: a plain summary written for language models.</li>
  </ul>
  <h2>AI inside SidDesk</h2>
  <p>A free AI model helps read your website into a first draft and phrases answers to questions. It only uses your approved profile, and says so when it doesn't know. Without AI, SidDesk uses rules and still works.</p>
  <h2>Your private link</h2>
  <p>There are no passwords. When you set up a desk you get a private link. Anyone with it can manage your desk, so keep it safe. You can replace it at any time in Settings.</p>
</main>${siteFooter()}`,
  });
}

export function privacyPage(): Response {
  return page({
    title: "Privacy · SidDesk",
    body: html`${siteHeader()}
<main class="narrow prose">
  <h1>Privacy</h1>
  <ul>
    <li><strong>Business profiles</strong> are public once you publish them. That's the point: assistants need to read them.</li>
    <li><strong>Requests</strong> (name, contact details, message) are visible only to the business they were sent to. Spam is deleted after 30 days. A business can delete its desk and every request with it.</li>
    <li><strong>No tracking.</strong> No analytics, ads or third-party cookies. The only cookie is the one that keeps a business owner signed in to their own desk.</li>
    <li><strong>Rate limits</strong> use a one-way hash of the visitor's IP address, never the address itself.</li>
    <li><strong>AI</strong>: website text and questions may be processed by the configured free AI provider (Cloudflare Workers AI or Google Gemini) to draft profiles and answer questions.</li>
    <li>SidDesk is open source, so you can check all of this in the code, or run your own copy.</li>
  </ul>
</main>${siteFooter()}`,
  });
}

/** Shown once after setup: the private link, then a button that signs in. */
export function createdPage(desk: Desk, token: string, origin: string, info: { pagesRead: string[]; usedAi: boolean; fetchError?: string; rotated?: boolean }): Response {
  const link = `${origin}/manage/${desk.slug}#k=${token}`;
  return page({
    title: info.rotated ? "Your new private link · SidDesk" : "Your desk is ready to check · SidDesk",
    noindex: true,
    scripts: ["/assets/manage.js"],
    body: html`${siteHeader()}
<main class="narrow">
  <h1>${info.rotated ? "Here's your new private link" : "Your desk is drafted"}</h1>
  ${info.rotated ? html`<p>Your old link has stopped working. This device stays signed in.</p>` : ""}
  ${info.fetchError ? html`<p class="notice">${info.fetchError} We started a blank profile instead.</p>` : ""}
  ${info.pagesRead.length ? html`<p>SidDesk read ${info.pagesRead.length} page${info.pagesRead.length === 1 ? "" : "s"} of your site${info.usedAi ? " with a free AI model" : ""}. Check every detail before you publish: anything wrong here is what assistants will tell your customers.</p>` : ""}
  <div class="card key">
    <h2>Save your private link</h2>
    <p>This is the only way back into your desk. There's no password. Bookmark it or save it in your password manager.</p>
    <div class="copy-row"><input id="private-link" type="text" readonly value="${link}" aria-label="Your private link"><button type="button" class="secondary" data-copy="#private-link">Copy</button></div>
  </div>
  <form method="post" action="/manage/${desk.slug}/session">
    <input type="hidden" name="token" value="${token}">
    <button type="submit">${info.rotated ? "Back to my desk" : "I've saved it. Open my desk"}</button>
  </form>
</main>${siteFooter()}`,
  });
}

/** Landing for the private link: the token sits in the URL fragment and is posted by manage.js. */
export function signInPage(slug: string, error?: string): Response {
  return page({
    title: "Open your desk · SidDesk",
    noindex: true,
    scripts: ["/assets/manage.js"],
    body: html`${siteHeader()}
<main class="narrow">
  <h1>Open your desk</h1>
  ${error ? html`<p class="error" role="alert">${error}</p>` : html`<p>Signing you in…</p>`}
  <form method="post" action="/manage/${slug}/session" id="signin">
    <div class="field">
      <label for="token">Private key</label>
      <span class="hint" id="token-hint">The part of your private link after <code>#k=</code>.</span>
      <input id="token" name="token" type="password" autocomplete="off" aria-describedby="token-hint" required>
    </div>
    <button type="submit">Open</button>
  </form>
</main>${siteFooter()}`,
  });
}

// ---------- dashboard ----------

type Tab = "inbox" | "profile" | "install" | "settings";

function tabs(slug: string, active: Tab, newCount: number): Raw {
  const t = (id: Tab, label: string) =>
    html`<a href="/manage/${slug}?tab=${id}" ${active === id ? raw('aria-current="page"') : ""}>${label}${id === "inbox" && newCount ? html` <span class="badge">${newCount}</span>` : ""}</a>`;
  return html`<nav class="tabs" aria-label="Desk sections">${t("inbox", "Inbox")}${t("profile", "Profile")}${t("install", "Install")}${t("settings", "Settings")}</nav>`;
}

function shell(desk: Desk, active: Tab, newCount: number, flash: string | null, content: Raw): Response {
  const live = desk.status === "live";
  return page({
    title: `${desk.profile.name || "Your desk"} · SidDesk`,
    noindex: true,
    scripts: ["/assets/manage.js"],
    body: html`${siteHeader(html`<a href="${live ? `/b/${desk.slug}` : `/manage/${desk.slug}/preview`}">${live ? "View live page" : "Preview"}</a>`)}
<main class="dash">
  <div class="dash-head">
    <div><p class="eyebrow">Your desk</p><h1>${desk.profile.name || "Untitled business"}</h1></div>
    <div class="state ${live ? "live" : "draft"}">
      <span>${live ? "Live" : "Draft"}</span>
      <form method="post" action="/manage/${desk.slug}/status"><input type="hidden" name="status" value="${live ? "draft" : "live"}"><button type="submit" class="${live ? "secondary" : ""}">${live ? "Unpublish" : "Publish"}</button></form>
    </div>
  </div>
  ${flash ? html`<p class="flash" role="status">${flash}</p>` : ""}
  ${tabs(desk.slug, active, newCount)}
  ${content}
</main>${siteFooter()}`,
  });
}

function timeAgo(ts: number): string {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ts * 1000).toISOString().slice(0, 10);
}

function channelLabel(c: string): string {
  return c === "page" ? "SidDesk page" : c === "webmcp" ? "AI on your site" : c === "mcp" ? "AI connector (MCP)" : "API";
}

function replyLink(desk: Desk, r: DeskRequest): Raw {
  if (/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(r.contact)) {
    const subject = encodeURIComponent(`Re: your ${kindLabel(r.kind).toLowerCase()} (${r.ref})`);
    const body = encodeURIComponent(`Hi ${r.name},\n\nThanks for getting in touch with ${desk.profile.name}.\n\n`);
    return html`<a class="button secondary" href="mailto:${r.contact}?subject=${raw(subject)}&amp;body=${raw(body)}">Reply by email</a>`;
  }
  const digits = r.contact.replace(/[^\d+]/g, "");
  if (digits.replace(/\D/g, "").length >= 7) return html`<a class="button secondary" href="tel:${digits}">Call ${r.contact}</a>`;
  return html`<span class="meta">Reply to ${r.contact}</span>`;
}

export function inboxTab(desk: Desk, requests: DeskRequest[], filter: string, newCount: number, flash: string | null): Response {
  const f = (id: string, label: string) => html`<a href="/manage/${desk.slug}?tab=inbox&amp;show=${id}" ${filter === id ? raw('aria-current="true"') : ""}>${label}</a>`;
  const list = requests.length
    ? html`<ul class="requests">${requests.map(
        (r) => html`<li class="req ${r.status} ${r.priority}">
          <div class="req-head">
            <span class="kind">${kindLabel(r.kind)}</span>
            ${r.priority === "urgent" ? html`<span class="pill urgent">Urgent</span>` : ""}
            ${r.status !== "new" ? html`<span class="pill">${r.status === "replied" ? "Replied" : r.status === "closed" ? "Closed" : "Spam"}</span>` : html`<span class="pill new">New</span>`}
            <span class="meta">${r.ref} · ${channelLabel(r.channel)} · ${timeAgo(r.createdAt)}</span>
          </div>
          <dl class="req-body">
            <dt>From</dt><dd>${r.name} · ${r.contact}</dd>
            ${r.service ? html`<dt>Service</dt><dd>${r.service}</dd>` : ""}
            ${r.preferredTime ? html`<dt>When</dt><dd>${r.preferredTime}</dd>` : ""}
            ${r.location ? html`<dt>Where</dt><dd>${r.location}</dd>` : ""}
            ${r.message ? html`<dt>Message</dt><dd class="msg">${r.message}</dd>` : ""}
            ${r.triageNote ? html`<dt>Note</dt><dd class="note">${r.triageNote}</dd>` : ""}
          </dl>
          <div class="req-actions">
            ${replyLink(desk, r)}
            <form method="post" action="/manage/${desk.slug}/requests/${r.id}">
              ${r.status !== "replied" ? html`<button name="status" value="replied" class="secondary">Mark replied</button>` : ""}
              ${r.status !== "closed" ? html`<button name="status" value="closed" class="secondary">Close</button>` : ""}
              ${r.status === "spam" ? html`<button name="status" value="new" class="secondary">Not spam</button>` : html`<button name="status" value="spam" class="ghost">Spam</button>`}
            </form>
          </div>
        </li>`,
      )}</ul>`
    : html`<div class="empty"><p>${filter === "spam" ? "No spam. Nice." : "No requests yet."}</p>${desk.status !== "live" ? html`<p>Publish your desk to start receiving requests.</p>` : html`<p>Share your page: <a href="/b/${desk.slug}">/b/${desk.slug}</a></p>`}</div>`;
  return shell(desk, "inbox", newCount, flash, html`<section aria-label="Inbox"><nav class="filters" aria-label="Filter requests">${f("open", "Open")}${f("all", "All")}${f("spam", "Spam")}</nav>${list}</section>`);
}

function input(name: string, label: string, value: string, opts: { type?: string; hint?: string; wide?: boolean; placeholder?: string; list?: string } = {}): Raw {
  return html`<div class="field${opts.wide ? " wide" : ""}"><label for="p-${name}">${label}</label>${opts.hint ? html`<span class="hint">${opts.hint}</span>` : ""}<input id="p-${name}" name="${name}" type="${opts.type ?? "text"}" value="${value}"${opts.placeholder ? raw(` placeholder="${opts.placeholder}"`) : ""}${opts.list ? raw(` list="${opts.list}"`) : ""}></div>`;
}

function textarea(name: string, label: string, value: string, hint?: string, rows = 3): Raw {
  return html`<div class="field wide"><label for="p-${name}">${label}</label>${hint ? html`<span class="hint">${hint}</span>` : ""}<textarea id="p-${name}" name="${name}" rows="${rows}">${value}</textarea></div>`;
}

let tzCache: string[] | null = null;
function timezones(): string[] {
  if (!tzCache) {
    try {
      tzCache = (Intl as any).supportedValuesOf("timeZone") as string[];
    } catch {
      tzCache = ["UTC"];
    }
  }
  return tzCache;
}

export function profileTab(desk: Desk, newCount: number, flash: string | null, problems: string[] = []): Response {
  const p: Profile = desk.profile;
  const svcRows = [...p.services, ...Array(3).fill({ name: "", price: "", duration: "", description: "", bookable: true })];
  const faqRows = [...p.faqs, ...Array(2).fill({ q: "", a: "" })];
  const polRows = [...p.policies, ...Array(2).fill({ title: "", text: "" })];
  const content = html`<form method="post" action="/manage/${desk.slug}/profile" class="editor">
  ${problems.length ? html`<div class="notice" role="alert"><p><strong>Before you can publish:</strong></p><ul>${problems.map((x) => html`<li>${x}</li>`)}</ul></div>` : ""}
  <fieldset><legend>The basics</legend>
    <div class="row">
      ${input("name", "Business name", p.name)}
      <div class="field"><label for="p-category">Type of business</label><select id="p-category" name="category">${CATEGORIES.map((c) => html`<option value="${c}" ${c === p.category ? raw("selected") : ""}>${c.replace(/([a-z])([A-Z])/g, "$1 $2")}</option>`)}</select></div>
    </div>
    ${input("tagline", "One-line summary", p.tagline, { wide: true, placeholder: "Family dental practice in central Leeds" })}
    ${textarea("description", "Description", p.description, "Two or three sentences. Assistants quote this.", 4)}
  </fieldset>
  <fieldset><legend>Contact and location</legend>
    <div class="row">${input("phone", "Phone", p.phone, { type: "tel" })}${input("email", "Public email", p.email, { type: "email" })}${input("website", "Website", p.website, { type: "url" })}</div>
    <div class="row">${input("street", "Street address", p.address.street)}${input("city", "Town or city", p.address.city)}</div>
    <div class="row">${input("region", "County, state or region", p.address.region)}${input("postalCode", "Postcode / ZIP", p.address.postalCode)}${input("country", "Country", p.address.country)}</div>
    ${input("areaServed", "Areas you serve", p.areaServed.join(", "), { wide: true, hint: "Separate with commas." })}
    ${input("languages", "Languages spoken", p.languages.join(", "), { wide: true, hint: "Separate with commas." })}
  </fieldset>
  <fieldset><legend>Opening hours</legend>
    <div class="field"><label for="p-timezone">Time zone</label><input id="p-timezone" name="timezone" value="${p.timezone}" list="tz-list" required><datalist id="tz-list">${timezones().map((z) => html`<option value="${z}"></option>`)}</datalist></div>
    <table class="hours-edit"><thead><tr><th scope="col">Day</th><th scope="col">Opens</th><th scope="col">Closes</th><th scope="col">Closed</th></tr></thead><tbody>
    ${DAYS.map((d) => {
      const h = p.hours.find((x) => x.day === d)!;
      return html`<tr><th scope="row">${d}</th>
        <td><input type="time" name="hours.${d}.opens" value="${h.opens}" aria-label="${d} opens"></td>
        <td><input type="time" name="hours.${d}.closes" value="${h.closes}" aria-label="${d} closes"></td>
        <td><input type="checkbox" name="hours.${d}.closed" ${h.closed ? raw("checked") : ""} aria-label="Closed on ${d}"></td></tr>`;
    })}
    </tbody></table>
    ${input("hoursNote", "Note about hours", p.hoursNote, { wide: true, placeholder: "Closed on bank holidays. Emergency call-outs 24/7." })}
  </fieldset>
  <fieldset><legend>Services</legend>
    <p class="hint">Leave a row's name empty to ignore it. Save to get more empty rows.</p>
    <div class="rows">${svcRows.map(
      (s, i) => html`<div class="svc-row">
        <div class="field"><label for="svc-${i}-name">Service</label><input id="svc-${i}-name" name="svc.${i}.name" value="${s.name}"></div>
        <div class="field"><label for="svc-${i}-price">Price</label><input id="svc-${i}-price" name="svc.${i}.price" value="${s.price}" placeholder="$80, from £40"></div>
        <div class="field"><label for="svc-${i}-duration">Time</label><input id="svc-${i}-duration" name="svc.${i}.duration" value="${s.duration}" placeholder="45 min"></div>
        <div class="field wide"><label for="svc-${i}-desc">Description</label><input id="svc-${i}-desc" name="svc.${i}.description" value="${s.description}"></div>
        <label class="check"><input type="checkbox" name="svc.${i}.bookable" ${s.bookable ? raw("checked") : ""}> Can be booked</label>
        ${s.name ? html`<label class="check"><input type="checkbox" name="svc.${i}.remove"> Remove</label>` : ""}
      </div>`,
    )}</div>
  </fieldset>
  <fieldset><legend>Questions and answers</legend>
    <div class="rows">${faqRows.map(
      (f, i) => html`<div class="faq-row">
        <div class="field wide"><label for="faq-${i}-q">Question</label><input id="faq-${i}-q" name="faq.${i}.q" value="${f.q}"></div>
        <div class="field wide"><label for="faq-${i}-a">Answer</label><textarea id="faq-${i}-a" name="faq.${i}.a" rows="2">${f.a}</textarea></div>
        ${f.q ? html`<label class="check"><input type="checkbox" name="faq.${i}.remove"> Remove</label>` : ""}
      </div>`,
    )}</div>
  </fieldset>
  <fieldset><legend>Policies</legend>
    <p class="hint">Cancellations, payment, insurance, parking, accessibility.</p>
    <div class="rows">${polRows.map(
      (x, i) => html`<div class="faq-row">
        <div class="field wide"><label for="pol-${i}-t">Title</label><input id="pol-${i}-t" name="pol.${i}.title" value="${x.title}"></div>
        <div class="field wide"><label for="pol-${i}-x">Policy</label><textarea id="pol-${i}-x" name="pol.${i}.text" rows="2">${x.text}</textarea></div>
        ${x.title ? html`<label class="check"><input type="checkbox" name="pol.${i}.remove"> Remove</label>` : ""}
      </div>`,
    )}</div>
  </fieldset>
  <fieldset><legend>Requests</legend>
    <label class="check"><input type="checkbox" name="acceptsBookings" ${p.acceptsBookings ? raw("checked") : ""}> Accept booking requests</label>
    <label class="check"><input type="checkbox" name="acceptsQuotes" ${p.acceptsQuotes ? raw("checked") : ""}> Accept quote requests</label>
    ${input("responseTime", "How quickly you reply", p.responseTime, { wide: true, placeholder: "We reply within one working day" })}
  </fieldset>
  <div class="save-bar"><button type="submit">Save profile</button></div>
</form>`;
  return shell(desk, "profile", newCount, flash, content);
}

function codeBox(id: string, label: string, value: string, hint?: string): Raw {
  return html`<div class="code-box"><label for="${id}">${label}</label>${hint ? html`<span class="hint">${hint}</span>` : ""}<div class="copy-row"><textarea id="${id}" readonly rows="${Math.min(8, value.split("\n").length + 1)}">${value}</textarea><button type="button" class="secondary" data-copy="#${id}">Copy</button></div></div>`;
}

export function installTab(desk: Desk, origin: string, newCount: number, flash: string | null, jsonLd: string): Response {
  const base = `${origin}/b/${desk.slug}`;
  const draft = desk.status !== "live";
  const content = html`<section class="install">
  ${draft ? html`<p class="notice">Your desk is a draft. These links start working when you publish.</p>` : ""}
  <ol class="install-steps">
    <li><h2>Link to your agent page</h2>
      <p>Add a “Book or ask a question” link on your website that points here. It works with every AI assistant that can browse, today.</p>
      ${codeBox("i-page", "Your page", base)}
    </li>
    <li><h2>Add WebMCP to your own site</h2>
      <p>Paste this before <code>&lt;/body&gt;</code> on every page. Most site builders have a place for this: Squarespace calls it Code Injection (footer), WordPress needs a header-and-footer code plugin, Webflow has custom code in site settings. Assistants in Chrome then see your booking, quote and question actions directly. It does nothing in browsers without WebMCP.</p>
      ${codeBox("i-script", "Script tag", `<script src="${origin}/w/${desk.slug}.js" async></script>`)}
    </li>
    <li><h2>Add structured data</h2>
      <p>Paste this into your site's <code>&lt;head&gt;</code> so search engines and assistants read your details correctly.</p>
      ${codeBox("i-ld", "schema.org JSON-LD", `<script type="application/ld+json">${jsonLd}</script>`)}
    </li>
    <li><h2>Publish an llms.txt</h2>
      <p>If you can upload files to your site's root, save this as <code>/llms.txt</code>. Otherwise link to SidDesk's copy.</p>
      ${codeBox("i-llms", "llms.txt address", `${base}/llms.txt`)}
    </li>
    <li><h2>Connect assistants with MCP</h2>
      <p>In Claude, go to Settings › Connectors › Add custom connector. In ChatGPT or any other MCP client, add a custom connector (MCP server) with this address. It needs no sign-in. Customers can do the same.</p>
      ${codeBox("i-mcp", "MCP endpoint", `${origin}/mcp/${desk.slug}`)}
    </li>
  </ol>
  <p>Want to see how assistants find your current site? Run the free <a href="https://github.com/SidEra-Labs-HQ/sidcheck">SidCheck</a> before and after.</p>
</section>`;
  return shell(desk, "install", newCount, flash, content);
}

export function settingsTab(desk: Desk, newCount: number, flash: string | null, alertsOn: boolean): Response {
  const content = html`<section class="settings">
  <form method="post" action="/manage/${desk.slug}/settings" class="card">
    <h2>Request alerts</h2>
    ${alertsOn ? html`<p>We'll email this address when a new request arrives.</p>` : html`<p class="notice">Email alerts aren't set up on this SidDesk server. Check your inbox here, or ask whoever runs this server to add an email key.</p>`}
    <div class="field"><label for="s-email">Alert email</label><input id="s-email" name="owner_email" type="email" value="${desk.ownerEmail ?? ""}" autocomplete="email"></div>
    <button type="submit">Save</button>
  </form>
  <form method="post" action="/manage/${desk.slug}/rotate" class="card">
    <h2>Replace your private link</h2>
    <p>If someone else might have your link, replace it. The old link stops working at once.</p>
    <button type="submit" class="secondary">Make a new private link</button>
  </form>
  <form method="post" action="/manage/${desk.slug}/signout" class="card">
    <h2>Sign out on this device</h2>
    <button type="submit" class="secondary">Sign out</button>
  </form>
  <form method="post" action="/manage/${desk.slug}/delete" class="card danger">
    <h2>Delete this desk</h2>
    <p>Deletes your profile, your page and every request. This can't be undone.</p>
    <div class="field"><label for="s-confirm">Type <code>${desk.slug}</code> to confirm</label><input id="s-confirm" name="confirm" autocomplete="off" required></div>
    <button type="submit" class="danger">Delete desk</button>
  </form>
</section>`;
  return shell(desk, "settings", newCount, flash, content);
}

export function newLinkPage(desk: Desk, token: string, origin: string): Response {
  return createdPage(desk, token, origin, { pagesRead: [], usedAi: false, rotated: true });
}

export { publishProblems };
