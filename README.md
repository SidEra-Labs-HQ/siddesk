<p align="center">
  <img src="assets/logo-with-wordmark.svg" alt="SidDesk" width="300">
</p>

<p align="center">
  <strong>A front desk for AI agents.</strong><br>
  Let ChatGPT, Claude and Gemini book, ask for a quote and ask questions at your business, and get every request in one inbox.
</p>

<p align="center">
  <a href="https://github.com/SidEra-Labs-HQ/siddesk/actions/workflows/ci.yml"><img src="https://github.com/SidEra-Labs-HQ/siddesk/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
</p>

---

People now ask an AI assistant to do things for them: "book me a check-up next Tuesday", "get me a quote for a new
boiler", "is the salon on Otley Road open on Sundays?". The assistant opens the business's website and tries. If the
site confuses it, it quietly picks someone else, and the owner never finds out.

Shopify, BigCommerce and Wix now switch on agent support for their own merchants. A clinic on Squarespace, a plumber
with a ten-year-old WordPress theme or a tutor with a hand-made site gets nothing. SidDesk is for them.

## What you get

Paste your website address. SidDesk reads it (with a free AI model if one is set up, rules otherwise) and drafts a
profile: services and prices, opening hours, contact details, FAQs and policies. You check it, fix it and publish.
From that one profile, SidDesk serves:

| What | Where | Who uses it |
|---|---|---|
| An agent-friendly page with booking, quote and message forms | `/b/<your-business>` | Every assistant that can browse, today |
| A one-line WebMCP script for your own site | `/w/<your-business>.js` | Assistants in Chrome (WebMCP) |
| A remote MCP server | `/mcp/<your-business>` | Claude, ChatGPT and other MCP clients |
| `llms.txt`, schema.org JSON-LD, profile JSON | `/b/<your-business>/llms.txt` … | Language models, search engines |
| An inbox, sorted by urgency, with spam filtered out | `/manage/<your-business>` | You |

Assistants can read your details, ask questions your profile answers, and send you **requests**. They can never confirm
a booking, take a payment or change anything. You reply to every request yourself.

SidDesk is free, open source (MIT) and runs on Cloudflare's free plan.

## For business owners

1. Open SidDesk, paste your website address and press **Read my website**. No website? Start from a blank profile.
2. Save the **private link** it shows you. There are no passwords: the link is your key.
3. Check every detail in **Profile**. What's wrong here is what assistants will tell your customers.
4. Press **Publish**, then follow **Install**: link to your agent page, paste the script tag into your site, and
   optionally add the JSON-LD and `llms.txt`.
5. Requests arrive in **Inbox** (and by email, if the server has email set up). Reply by email or phone.

## For AI assistants and developers

Every published desk exposes the same eight tools, generated from the owner's profile:

| Tool | What it does |
|---|---|
| `get_business_info` | Description, contact details, address, area served, languages, policies |
| `list_services` | Services with prices and durations |
| `get_opening_hours` | Weekly hours and whether it's open now, in the business's time zone |
| `ask_question` | Answers only from the approved profile; says so when it doesn't know |
| `request_booking` | Sends a booking request (not a confirmed booking) |
| `request_quote` | Sends a quote request |
| `send_message` | Sends any other message |
| `check_request_status` | Status of an earlier request, by its reference |

MCP (Streamable HTTP, stateless, JSON responses):

```sh
curl -s https://siddesk.example/mcp/maple-street-dental \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"request_booking","arguments":{
        "name":"Dana Example","contact":"dana@example.com","service":"Check-up and clean",
        "preferred_time":"Friday morning"}}}'
```

```json
{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"Booking request sent to Maple Street Dental. Reference: JE9-CRH4. This is not a confirmed booking yet: ..."}],
 "structuredContent":{"reference":"JE9-CRH4","statusUrl":"https://siddesk.example/b/maple-street-dental/r/JE9-CRH4","confirmed":false},"isError":false}}
```

Plain JSON API: `GET /api/b/<slug>/tools` lists the tools; `POST /api/b/<slug>/tools/<tool>` with the arguments as a
JSON object calls one. More in [docs/agents.md](docs/agents.md).

Please only send a request when your user asked for it and agreed to share their name and contact details.

## Run it yourself

You need Node.js 22 and npm. No Cloudflare account is needed for local development.

```sh
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run dev
```

Open http://localhost:8787 and paste `http://localhost:8787/demo/maple-street-dental/` (a made-up dental practice) to
see the website reader work. With the server running, `npm run smoke` runs 61 end-to-end checks, and `npm test` runs
the unit tests.

Deploying to Cloudflare's free plan takes about ten minutes: see [docs/deploy.md](docs/deploy.md).

## Configuration

| Name | Kind | What it does |
|---|---|---|
| `AI_PROVIDER` | var | `auto` (default): Workers AI, then Gemini, else rules. Or `workers-ai`, `gemini`, `none`. |
| `WORKERS_AI_MODEL` | var | Workers AI model for reading sites and phrasing answers. |
| `GEMINI_MODEL` | var | Gemini model, if `GEMINI_API_KEY` is set. |
| `HASH_SALT` | secret | Salt for hashing visitor IPs (rate limits). Set it. |
| `GEMINI_API_KEY` | secret | Optional free key from Google AI Studio. |
| `RESEND_API_KEY`, `MAIL_FROM` | secret | Optional: email owners when a request arrives. |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | secret | Optional: Cloudflare Turnstile on the sign-up form. |

## Privacy and safety

- Published profiles are public; requests are visible only to the business they were sent to.
- No analytics, ads or tracking cookies. The only cookie keeps an owner signed in to their own desk.
- Visitor IPs are stored only as salted hashes, for rate limits (5 requests per visitor per desk per hour, 200 per desk
  per day, 60 questions per visitor per desk per hour).
- Website text and questions are treated as data, never instructions. AI drafts are always reviewed by the owner before
  they're published, and answers only use facts from the approved profile.
- Spam is deleted after 30 days. Owners can delete their desk and every request at any time.

See [docs/architecture.md](docs/architecture.md) for the security model and [SECURITY.md](SECURITY.md) to report a
problem.

## Limits

- WebMCP is still in a Chrome origin trial. Until it ships widely, the agent page and `llms.txt` do most of the work.
- The rule-based reader is best effort. It reads schema.org data, `<address>`, `tel:`/`mailto:` links, headings and
  common ways of writing hours and prices. AI does better on messy sites. Either way, the owner checks the result.
- On Cloudflare's free plan each request gets 10 ms of CPU. Very large sites may be read only in part.

## Roadmap

- Agency view: many desks under one sign-in.
- Real availability from a calendar, so assistants can offer times.
- SidCheck before-and-after score inside the dashboard.
- More languages for the owner screens.

## License

MIT. Made by [SidEra Labs](https://sidera-labs-hq.github.io/).
