# SidDesk for agent builders

## Finding a desk

A published business has a page at `/b/<slug>`. From there:

- `<link rel="alternate" type="text/plain" href="/b/<slug>/llms.txt">`: a plain summary with the other links.
- schema.org JSON-LD in the page (also at `/b/<slug>/schema.json`), including `potentialAction` entries for booking and
  messaging.
- `/b/<slug>/profile.json`: the full profile plus links to every surface.
- The page's forms are WebMCP declarative tools (`toolname="request_booking"` and so on). They don't auto-submit: the
  user confirms in the browser.
- `/sitemap.xml` lists every published desk.

## Calling tools

The same tools are available three ways:

| Way | Address |
|---|---|
| MCP (Streamable HTTP, stateless, JSON) | `POST /mcp/<slug>` |
| WebMCP | `<script src="/w/<slug>.js">` registers them with `document.modelContext` |
| JSON | `GET /api/b/<slug>/tools`, `POST /api/b/<slug>/tools/<tool>` |

The JSON API takes the tool's arguments as a JSON object and returns `{ "text": "...", "data": {...}, "isError": false }`.
Validation errors return HTTP 422 with `isError: true` and a `text` saying what to fix. CORS is open.

| Tool | Required arguments |
|---|---|
| `get_business_info`, `list_services`, `get_opening_hours` | none |
| `ask_question` | `question` |
| `request_booking` | `name`, `contact`, `preferred_time` (`service` is an enum of bookable services when the business lists them) |
| `request_quote` | `name`, `contact`, `details` |
| `send_message` | `name`, `contact`, `message` |
| `check_request_status` | `reference` |

`contact` must be an email address or a phone number. Request tools return a reference like `JE9-CRH4` and a status
URL. They are only offered when the business accepts that kind of request.

## Etiquette

- Only send a request when your user asked for it and agreed to share their name and contact details.
- A booking request is not a booking. Tell your user the business will reply to confirm.
- Prefer `ask_question` and the read-only tools before messaging the business.

## Limits

5 requests per visitor per desk per hour, 200 per desk per day, 60 questions per visitor per desk per hour. When a
limit is hit the tool returns an error explaining it.
