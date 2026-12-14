// Small HTML helpers. Everything user-supplied goes through esc() or attr().

export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const attr = esc;

/** Marks a string as already-safe HTML. */
export class Raw {
  constructor(public readonly html: string) {}
  toString(): string {
    return this.html;
  }
}

export function raw(html: string): Raw {
  return new Raw(html);
}

/** Tagged template: interpolations are escaped unless they are Raw or arrays of Raw. */
export function html(strings: TemplateStringsArray, ...values: unknown[]): Raw {
  let out = "";
  strings.forEach((s, i) => {
    out += s;
    if (i < values.length) out += render(values[i]);
  });
  return new Raw(out);
}

function render(v: unknown): string {
  if (v === null || v === undefined || v === false) return "";
  if (v instanceof Raw) return v.html;
  if (Array.isArray(v)) return v.map(render).join("");
  return esc(v);
}

/** JSON for a <script type="application/ld+json"> block: no way to break out of the tag. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export interface PageOptions {
  title: string;
  description?: string;
  body: Raw;
  head?: Raw;
  scripts?: string[];
  turnstile?: boolean;
  noindex?: boolean;
  status?: number;
  canonical?: string;
}

const LOGO = `<svg class="logo-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><use href="/assets/logo.svg#mark"></use></svg>`;

export function page(opts: PageOptions): Response {
  const scripts = (opts.scripts ?? []).map((s) => `<script src="${attr(s)}" defer></script>`).join("");
  const turnstile = opts.turnstile ? `<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>` : "";
  const doc = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)}</title>
${opts.description ? `<meta name="description" content="${attr(opts.description)}">` : ""}
${opts.noindex ? `<meta name="robots" content="noindex">` : ""}
${opts.canonical ? `<link rel="canonical" href="${attr(opts.canonical)}">` : ""}
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/site.css">
${opts.head?.html ?? ""}
${scripts}${turnstile}
</head>
<body>
${opts.body.html}
</body>
</html>`;
  return new Response(doc, {
    status: opts.status ?? 200,
    headers: htmlHeaders(Boolean(opts.turnstile)),
  });
}

export function htmlHeaders(turnstile = false): Headers {
  const ts = turnstile ? " https://challenges.cloudflare.com" : "";
  return new Headers({
    "content-type": "text/html; charset=utf-8",
    "content-security-policy": [
      "default-src 'self'",
      `script-src 'self'${ts}`,
      `frame-src${turnstile ? ts : " 'none'"}`,
      "style-src 'self'",
      "img-src 'self' data:",
      "connect-src 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "object-src 'none'",
    ].join("; "),
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    "cache-control": "no-store",
  });
}

export function siteHeader(right: Raw | string = ""): Raw {
  return html`<header class="site-header"><a class="brand" href="/">${raw(LOGO)}<span>SidDesk</span></a><nav>${right instanceof Raw ? right : raw(String(right))}</nav></header>`;
}

export function siteFooter(): Raw {
  return html`<footer class="site-footer"><p>SidDesk is free and open source, made by <a href="https://sidera-labs-hq.github.io/">SidEra Labs</a>. <a href="/about">How it works</a> · <a href="/privacy">Privacy</a> · <a href="https://github.com/SidEra-Labs-HQ/siddesk">Source</a></p></footer>`;
}

export function notFound(message = "That page doesn't exist."): Response {
  return page({
    title: "Not found · SidDesk",
    status: 404,
    noindex: true,
    body: html`${siteHeader()}<main class="narrow"><h1>Not found</h1><p>${message}</p><p><a href="/">Go to the SidDesk home page</a></p></main>${siteFooter()}`,
  });
}

export function errorPage(status: number, title: string, message: string): Response {
  return page({
    title: `${title} · SidDesk`,
    status,
    noindex: true,
    body: html`${siteHeader()}<main class="narrow"><h1>${title}</h1><p>${message}</p><p><a href="/">Go to the SidDesk home page</a></p></main>${siteFooter()}`,
  });
}

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff", ...extra },
  });
}

export function redirect(location: string, status = 303, extra: HeadersInit = {}): Response {
  const h = new Headers(extra);
  h.set("location", location);
  return new Response(null, { status, headers: h });
}
