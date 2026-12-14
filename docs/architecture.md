# How SidDesk is built

One Cloudflare Worker (TypeScript, no runtime dependencies), one D1 database and a folder of static assets.

## Data flow

```
website ──reader──▶ draft profile ──owner edits──▶ profile (D1, one JSON column)
                                                     │
        ┌──────────────┬──────────────┬──────────────┼──────────────┬───────────────┐
        ▼              ▼              ▼              ▼              ▼               ▼
   agent page      llms.txt       JSON-LD      WebMCP script    MCP server     JSON tool API
   /b/<slug>                                    /w/<slug>.js    /mcp/<slug>    /api/b/<slug>/tools
        │                                            │              │               │
        └──────────── requests (booking, quote, message) ───────────┴───────────────┘
                                         │
                                  triage + rate limits ──▶ inbox (D1) ──▶ optional email alert
```

The profile is the single source of truth. Every surface is generated from it on each request, so they can't drift
apart. Tool definitions live in one place (`src/lib/tools.ts`) and feed the WebMCP script, the MCP server and the
JSON API.

## Modules

| Path | Job |
|---|---|
| `src/index.ts` | Router, owner actions, cron |
| `src/lib/profile.ts` | Profile type, normalisation, hours and open-now |
| `src/lib/extract.ts`, `extract-core.ts` | Website reader (HTMLRewriter collection; pure rules; AI merge) |
| `src/lib/ai.ts` | Workers AI / Gemini with fallbacks and JSON parsing |
| `src/lib/knowledge.ts` | Retrieval over profile facts and question answering |
| `src/lib/intake.ts` | Request validation and rule-based triage |
| `src/lib/service.ts` | Rate limits, saving requests, alerts |
| `src/lib/tools.ts` | The eight tools |
| `src/surfaces/agent.ts`, `mcp.ts` | Agent page, `llms.txt`, JSON-LD, WebMCP script, MCP |
| `src/owner/*` | Owner pages and the profile form parser |
| `migrations/` | D1 schema |

## Storage

- `desks`: slug, status (`draft`/`live`), profile JSON, SHA-256 of the private key, optional alert email, timestamps.
- `requests`: kind, channel, name, contact, details, status, priority, triage note, salted IP hash, timestamps.
- `hits`: rate-limit events, pruned daily.

## Security model

- **Owner sign-in.** A 256-bit random key is shown once, inside the URL fragment of the private link
  (`/manage/<slug>#k=<key>`), so it never appears in server logs. The page posts it once; the server compares SHA-256
  hashes in constant time and sets an `HttpOnly`, `SameSite=Strict` cookie scoped to `/manage/<slug>`. Owners can
  replace the key at any time. Sign-in attempts are rate limited.
- **CSRF.** Owner actions need the `SameSite=Strict` cookie and a same-origin `Origin` (or `Referer`) header.
- **XSS.** All HTML is built with an escaping template tag. CSP allows scripts only from the same origin (no inline
  scripts); JSON in script tags is escaped so it can't close the tag.
- **SSRF.** The reader fetches only public `http(s)` URLs on default ports: no credentials, private or link-local IP
  ranges, IP literals for IPv6, `localhost` (with or without a trailing dot) or internal names. Redirect targets are
  checked again. Pages are capped at 800 KB and 10 seconds.
- **Prompt injection.** Website text and questions are data. The reader's prompt says so, and its output is always a
  draft the owner reviews. Answers to questions use only facts retrieved from the approved profile; the model is told
  to reply UNKNOWN otherwise. Tools can only create requests; nothing an agent does is confirmed without the owner.
- **Abuse.** Rate limits per salted IP hash, a daily cap per desk, a honeypot field on forms, spam rules, and
  Turnstile on sign-up when configured.

## AI

Used for two things, both optional: drafting the profile from a site and phrasing answers from retrieved facts. It does
nothing else. Every call has a rules-only fallback, so SidDesk works with `AI_PROVIDER=none`.
