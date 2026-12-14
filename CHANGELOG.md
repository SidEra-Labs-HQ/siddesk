# Changelog

All notable changes to SidDesk are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/)
and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-14

First release.

### Added

- Website reader: drafts a business profile from a site's home page and up to four useful pages, using schema.org
  data, `<address>`, `tel:`/`mailto:` links, headings, hours and prices in text, and an optional free AI model
  (Cloudflare Workers AI or Gemini).
- Owner dashboard with private-link sign-in: profile editor, publish and unpublish, inbox sorted by urgency with rule
  based spam filtering, install snippets, alert email, link replacement, sign out and delete.
- Agent page per business with booking, quote and message forms declared as WebMCP tools, schema.org JSON-LD,
  `llms.txt`, profile JSON and request status pages.
- WebMCP script for owners' own sites (`document.modelContext.registerTool`).
- Remote MCP server per business (Streamable HTTP, stateless; protocol versions 2025-11-25, 2025-06-18, 2025-03-26 and
  2024-11-05) and a JSON tool API with CORS.
- Eight tools: `get_business_info`, `list_services`, `get_opening_hours`, `ask_question`, `request_booking`,
  `request_quote`, `send_message`, `check_request_status`.
- Optional owner email alerts (Resend) and Cloudflare Turnstile on sign-up.
- Rate limits by salted IP hash, honeypot fields, sitemap, daily clean-up cron.
- Unit tests (Vitest), an end-to-end smoke test, two fictional demo sites and CI.
