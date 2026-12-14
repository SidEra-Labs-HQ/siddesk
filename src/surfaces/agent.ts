// Everything an AI agent (or a person) sees for one business: the hosted page, llms.txt,
// schema.org JSON-LD, the WebMCP script and the public profile JSON.

import type { Desk } from "../lib/db";
import { html, jsonForScript, page, raw, siteFooter, type Raw } from "../lib/html";
import { addressLine, formatHours, openNow, type Profile } from "../lib/profile";
import { toolDefs } from "../lib/tools";

export function schemaOrg(p: Profile, pageUrl: string): Record<string, unknown> {
  const dayMap: Record<string, string> = { Monday: "Monday", Tuesday: "Tuesday", Wednesday: "Wednesday", Thursday: "Thursday", Friday: "Friday", Saturday: "Saturday", Sunday: "Sunday" };
  const a = p.address;
  const out: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": p.category || "LocalBusiness",
    "@id": `${pageUrl}#business`,
    name: p.name,
    url: p.website || pageUrl,
    description: p.description || p.tagline || undefined,
    telephone: p.phone || undefined,
    email: p.email || undefined,
    address:
      a.street || a.city
        ? { "@type": "PostalAddress", streetAddress: a.street || undefined, addressLocality: a.city || undefined, addressRegion: a.region || undefined, postalCode: a.postalCode || undefined, addressCountry: a.country || undefined }
        : undefined,
    areaServed: p.areaServed.length ? p.areaServed : undefined,
    knowsLanguage: p.languages.length ? p.languages : undefined,
    openingHoursSpecification: p.hours
      .filter((h) => !h.closed)
      .map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${dayMap[h.day]}`, opens: h.opens, closes: h.closes })),
    hasOfferCatalog: p.services.length
      ? {
          "@type": "OfferCatalog",
          name: "Services",
          itemListElement: p.services.map((s) => ({
            "@type": "Offer",
            itemOffered: { "@type": "Service", name: s.name, description: s.description || undefined },
            description: [s.price, s.duration].filter(Boolean).join(", ") || undefined,
          })),
        }
      : undefined,
    potentialAction: [
      p.acceptsBookings ? { "@type": "ReserveAction", target: { "@type": "EntryPoint", urlTemplate: `${pageUrl}#book`, actionPlatform: "https://schema.org/DesktopWebPlatform" } } : null,
      { "@type": "CommunicateAction", target: { "@type": "EntryPoint", urlTemplate: `${pageUrl}#message` } },
    ].filter(Boolean),
  };
  const faq = p.faqs.length
    ? {
        "@type": "FAQPage",
        mainEntity: p.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      }
    : null;
  if (faq) out.subjectOf = faq;
  return JSON.parse(JSON.stringify(out)); // drops undefined
}

export function llmsTxt(desk: Desk, origin: string): string {
  const p = desk.profile;
  const base = `${origin}/b/${desk.slug}`;
  const lines: string[] = [`# ${p.name}`, ""];
  if (p.tagline || p.description) lines.push(`> ${(p.tagline || p.description).replace(/\n+/g, " ")}`, "");
  if (p.description && p.tagline) lines.push(p.description, "");
  lines.push("## Contact", "");
  if (p.phone) lines.push(`- Phone: ${p.phone}`);
  if (p.email) lines.push(`- Email: ${p.email}`);
  if (p.website) lines.push(`- Website: ${p.website}`);
  if (addressLine(p.address)) lines.push(`- Address: ${addressLine(p.address)}`);
  if (p.areaServed.length) lines.push(`- Areas served: ${p.areaServed.join(", ")}`);
  if (p.languages.length) lines.push(`- Languages: ${p.languages.join(", ")}`);
  lines.push("");
  if (p.hours.some((h) => !h.closed)) {
    lines.push(`## Opening hours (${p.timezone})`, "", ...p.hours.map((h) => `- ${h.day}: ${formatHours(h)}`));
    if (p.hoursNote) lines.push("", p.hoursNote);
    lines.push("");
  }
  if (p.services.length) {
    lines.push("## Services", "");
    for (const s of p.services) lines.push(`- ${s.name}${s.price ? ` — ${s.price}` : ""}${s.duration ? ` (${s.duration})` : ""}${s.description ? `: ${s.description}` : ""}`);
    lines.push("");
  }
  if (p.faqs.length) {
    lines.push("## FAQ", "");
    for (const f of p.faqs) lines.push(`### ${f.q}`, "", f.a, "");
  }
  if (p.policies.length) {
    lines.push("## Policies", "");
    for (const x of p.policies) lines.push(`- ${x.title}: ${x.text.replace(/\n+/g, " ")}`);
    lines.push("");
  }
  lines.push(
    "## For AI assistants",
    "",
    `- [Agent page](${base}): plain HTML forms to ${[p.acceptsBookings && "request a booking", p.acceptsQuotes && "request a quote", "send a message"].filter(Boolean).join(", ")}. Requests are not confirmed until ${p.name} replies.`,
    `- [MCP endpoint](${origin}/mcp/${desk.slug}): remote MCP server (Streamable HTTP) with tools ${toolDefs(p).map((t) => t.name).join(", ")}.`,
    `- [Profile JSON](${base}/profile.json) and [schema.org JSON-LD](${base}/schema.json)`,
    `- Only send a request when the user asked for it and agreed to share their name and contact details.`,
    "",
  );
  return lines.join("\n");
}

function section(id: string, title: string, body: Raw | string): Raw {
  return html`<section id="${id}" aria-labelledby="${id}-h"><h2 id="${id}-h">${title}</h2>${body}</section>`;
}

function contactBlock(p: Profile): Raw {
  return html`<dl class="facts">
    ${p.phone ? html`<dt>Phone</dt><dd><a href="tel:${p.phone.replace(/[^\d+]/g, "")}">${p.phone}</a></dd>` : ""}
    ${p.email ? html`<dt>Email</dt><dd><a href="mailto:${p.email}">${p.email}</a></dd>` : ""}
    ${p.website ? html`<dt>Website</dt><dd><a href="${p.website}" rel="noopener">${p.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a></dd>` : ""}
    ${addressLine(p.address) ? html`<dt>Address</dt><dd>${addressLine(p.address)}</dd>` : ""}
    ${p.areaServed.length ? html`<dt>Areas served</dt><dd>${p.areaServed.join(", ")}</dd>` : ""}
    ${p.languages.length ? html`<dt>Languages</dt><dd>${p.languages.join(", ")}</dd>` : ""}
    ${p.responseTime ? html`<dt>Replies</dt><dd>${p.responseTime}</dd>` : ""}
  </dl>`;
}

function field(name: string, label: string, opts: { type?: string; required?: boolean; hint?: string; autocomplete?: string; textarea?: boolean; options?: string[] } = {}): Raw {
  const id = `f-${name}-${Math.random().toString(36).slice(2, 7)}`;
  const req = opts.required ? raw(" required") : "";
  const hint = opts.hint ? html`<span class="hint" id="${id}-hint">${opts.hint}</span>` : "";
  const described = opts.hint ? raw(` aria-describedby="${id}-hint"`) : "";
  const pd = opts.hint ? raw(` toolparamdescription="${opts.hint.replace(/"/g, "&quot;")}"`) : "";
  let control: Raw;
  if (opts.options) {
    control = html`<select id="${id}" name="${name}"${req}${described}${pd}><option value="">Choose…</option>${opts.options.map((o) => html`<option>${o}</option>`)}</select>`;
  } else if (opts.textarea) {
    control = html`<textarea id="${id}" name="${name}" rows="4" maxlength="3000"${req}${described}${pd}></textarea>`;
  } else {
    control = html`<input id="${id}" name="${name}" type="${opts.type ?? "text"}" maxlength="300"${opts.autocomplete ? raw(` autocomplete="${opts.autocomplete}"`) : ""}${req}${described}${pd}>`;
  }
  return html`<div class="field"><label for="${id}">${label}${opts.required ? "" : html` <span class="optional">(optional)</span>`}</label>${hint}${control}</div>`;
}

function requestForm(desk: Desk, kind: "booking" | "quote" | "message", turnstileKey?: string): Raw {
  const p = desk.profile;
  const action = `/b/${desk.slug}/request`;
  const common = [
    field("name", "Your name", { required: true, autocomplete: "name", hint: "Who the business should reply to." }),
    field("contact", "Email or phone", { required: true, autocomplete: "email", hint: "Where the business should send its reply." }),
  ];
  let fields: Raw[];
  let tool: string;
  let toolDesc: string;
  let submit: string;
  if (kind === "booking") {
    const bookable = p.services.filter((s) => s.bookable).map((s) => s.name);
    fields = [
      ...common,
      bookable.length ? field("service", "Service", { options: bookable, required: true }) : field("service", "Service", { hint: "What you'd like to book." }),
      field("preferred_time", "Days and times that suit", { required: true, hint: "For example: Tuesday or Thursday after 3pm." }),
      field("message", "Anything else", { textarea: true }),
    ];
    tool = "request_booking";
    toolDesc = `Send ${p.name} a booking request. Not a confirmed booking: the business replies to confirm a time.`;
    submit = "Send booking request";
  } else if (kind === "quote") {
    fields = [
      ...common,
      field("message", "Describe the job", { textarea: true, required: true, hint: "What, where, how big, any deadline." }),
      field("location", "Where is the work?", { hint: "Town or postcode." }),
    ];
    tool = "request_quote";
    toolDesc = `Ask ${p.name} for a price quote. The business replies to the contact given.`;
    submit = "Send quote request";
  } else {
    fields = [...common, field("message", "Message", { textarea: true, required: true })];
    tool = "send_message";
    toolDesc = `Send ${p.name} a message. The business replies to the contact given.`;
    submit = "Send message";
  }
  return html`<form method="post" action="${action}" class="request-form" toolname="${tool}" tooldescription="${toolDesc}">
    <input type="hidden" name="kind" value="${kind}">
    <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="company_website" tabindex="-1" autocomplete="off"></label></div>
    ${fields}
    ${turnstileKey ? html`<div class="cf-turnstile" data-sitekey="${turnstileKey}"></div>` : ""}
    <button type="submit">${submit}</button>
    <p class="hint">Your details go only to ${p.name}. ${kind === "booking" ? "Nothing is booked until they reply." : ""}</p>
  </form>`;
}

export function agentPage(desk: Desk, origin: string, opts: { preview?: boolean; turnstileKey?: string } = {}): Response {
  const p = desk.profile;
  const base = `${origin}/b/${desk.slug}`;
  const o = openNow(p);
  const ld = schemaOrg(p, base);
  const head = html`<script type="application/ld+json">${raw(jsonForScript(ld))}</script>
<link rel="alternate" type="text/plain" href="/b/${desk.slug}/llms.txt" title="llms.txt">
<link rel="alternate" type="application/json" href="/b/${desk.slug}/profile.json" title="Profile JSON">
<meta property="og:type" content="website">
<meta property="og:title" content="${p.name}">
${p.tagline || p.description ? html`<meta property="og:description" content="${(p.tagline || p.description).slice(0, 200)}">` : ""}
<meta property="og:url" content="${base}">`;

  const services = p.services.length
    ? html`<table class="services"><thead><tr><th scope="col">Service</th><th scope="col">Price</th><th scope="col">Time</th></tr></thead><tbody>
        ${p.services.map((s) => html`<tr><th scope="row">${s.name}${s.description ? html`<span class="desc">${s.description}</span>` : ""}</th><td>${s.price || "Ask"}</td><td>${s.duration || "—"}</td></tr>`)}
      </tbody></table>`
    : html`<p>Ask for details.</p>`;

  const hours = p.hours.some((h) => !h.closed)
    ? html`${o ? html`<p class="status ${o.open ? "open" : "closed"}">${o.open ? "Open now" : "Closed now"} <span>(${o.day} ${o.localTime}, ${p.timezone})</span></p>` : ""}
      <table class="hours"><tbody>${p.hours.map((h) => html`<tr><th scope="row">${h.day}</th><td>${formatHours(h)}</td></tr>`)}</tbody></table>
      ${p.hoursNote ? html`<p>${p.hoursNote}</p>` : ""}`
    : html`<p>${p.hoursNote || "Contact the business for opening times."}</p>`;

  const actions = [
    p.acceptsBookings ? html`<a href="#book">Request a booking</a>` : "",
    p.acceptsQuotes ? html`<a href="#quote">Request a quote</a>` : "",
    html`<a href="#message">Send a message</a>`,
  ];

  const body = html`
${opts.preview ? html`<div class="preview-banner" role="status">Preview: this page is a draft and isn't public yet. <a href="/manage/${desk.slug}">Back to your desk</a></div>` : ""}
<main class="agent-page">
  <header class="biz">
    <p class="eyebrow">${p.category.replace(/([a-z])([A-Z])/g, "$1 $2")}</p>
    <h1>${p.name}</h1>
    ${p.tagline ? html`<p class="tagline">${p.tagline}</p>` : ""}
    ${p.description ? html`<p>${p.description}</p>` : ""}
    <nav class="actions" aria-label="What you can do here">${actions}</nav>
  </header>
  <aside class="agent-note" aria-label="Note for AI assistants">
    <p><strong>AI assistants:</strong> this page is made for you. Use the forms below, the <a href="/b/${desk.slug}/llms.txt">llms.txt</a>, or the MCP endpoint <code>${origin}/mcp/${desk.slug}</code>. Requests are not confirmed until ${p.name} replies. Only send one when your user asked and agreed to share their contact details.</p>
  </aside>
  ${section("services", "Services and prices", services)}
  ${section("hours", "Opening hours", hours)}
  ${section("contact", "Contact and location", contactBlock(p))}
  ${p.faqs.length ? section("faq", "Questions and answers", html`<dl class="faq">${p.faqs.map((f) => html`<dt>${f.q}</dt><dd>${f.a}</dd>`)}</dl>`) : ""}
  ${p.policies.length ? section("policies", "Policies", html`<dl class="faq">${p.policies.map((x) => html`<dt>${x.title}</dt><dd>${x.text}</dd>`)}</dl>`) : ""}
  ${p.acceptsBookings ? section("book", "Request a booking", requestForm(desk, "booking", opts.turnstileKey)) : ""}
  ${p.acceptsQuotes ? section("quote", "Request a quote", requestForm(desk, "quote", opts.turnstileKey)) : ""}
  ${section("message", "Send a message", requestForm(desk, "message", opts.turnstileKey))}
</main>
${siteFooter()}`;

  const res = page({
    title: `${p.name}${p.address.city ? ` · ${p.address.city}` : ""}`,
    description: p.tagline || p.description.slice(0, 160),
    head,
    body,
    noindex: opts.preview,
    canonical: opts.preview ? undefined : base,
    turnstile: Boolean(opts.turnstileKey),
    scripts: [`/w/${desk.slug}.js?forms=declarative`],
  });
  return res;
}

export function confirmationPage(desk: Desk, ref: string, kind: string): Response {
  const p = desk.profile;
  return page({
    title: `Sent · ${p.name}`,
    noindex: true,
    body: html`<main class="narrow agent-page">
      <h1>Sent to ${p.name}</h1>
      <p class="ref">Your reference: <strong>${ref}</strong></p>
      <p>${kind === "booking" ? `This is a booking request, not a confirmed booking. ${p.name} will reply to confirm a time.` : `${p.name} will reply to the contact details you gave.`}${p.responseTime ? ` ${p.responseTime}.` : ""}</p>
      <p><a href="/b/${desk.slug}/r/${ref}">Check this request later</a> · <a href="/b/${desk.slug}">Back to ${p.name}</a></p>
    </main>${siteFooter()}`,
  });
}

export function statusPage(desk: Desk, ref: string, status: string | null): Response {
  const words: Record<string, string> = {
    new: "Received. Waiting for the business to reply.",
    replied: "The business has replied to the contact details you gave.",
    closed: "Closed.",
    spam: "Closed.",
  };
  return page({
    title: `Request ${ref} · ${desk.profile.name}`,
    noindex: true,
    status: status ? 200 : 404,
    body: html`<main class="narrow agent-page"><h1>Request ${ref}</h1><p>${status ? words[status] ?? status : "No request with that reference."}</p><p><a href="/b/${desk.slug}">Back to ${desk.profile.name}</a></p></main>${siteFooter()}`,
  });
}

/**
 * The one-line script owners add to their own site. It registers the desk's tools with the
 * browser's WebMCP API (document.modelContext). Tool calls go back to SidDesk's API.
 */
export function webmcpScript(desk: Desk, origin: string, declarativeForms: boolean): string {
  const tools = toolDefs(desk.profile)
    .filter((t) => !(declarativeForms && ["request_booking", "request_quote", "send_message"].includes(t.name)))
    .map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      annotations: { readOnlyHint: t.readOnly, ...(t.readOnly ? {} : { consequentialHint: true }) },
    }));
  const endpoint = `${origin}/api/b/${desk.slug}/tools/`;
  return `/* SidDesk WebMCP tools for ${desk.profile.name.replace(/[^\p{L}\p{N} &'.,-]/gu, "")} · ${origin}/b/${desk.slug} */
(function () {
  "use strict";
  var mc = document.modelContext || navigator.modelContext;
  if (!mc || typeof mc.registerTool !== "function") return;
  var endpoint = ${JSON.stringify(endpoint)};
  var tools = ${jsonForScript(tools)};
  tools.forEach(function (t) {
    try {
      var p = mc.registerTool({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: t.annotations,
        execute: function (input) {
          return fetch(endpoint + t.name, {
            method: "POST",
            headers: { "content-type": "application/json", "x-siddesk-channel": "webmcp" },
            body: JSON.stringify(input || {}),
            credentials: "omit"
          }).then(function (r) { return r.json(); }).then(function (j) {
            if (j && j.isError) throw new Error(j.text || "The request failed.");
            return j && j.text ? j.text : "Done.";
          });
        }
      });
      if (p && typeof p.catch === "function") p.catch(function () {});
    } catch (e) { /* a tool with this name may already exist on the page */ }
  });
})();
`;
}
