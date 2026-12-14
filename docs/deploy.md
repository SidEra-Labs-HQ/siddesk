# Deploy SidDesk to Cloudflare (free plan)

Everything below fits in Cloudflare's free plan: Workers (100,000 requests a day), D1 (500 MB, 5 million row reads and
100,000 row writes a day), static assets (free) and Workers AI (a free daily allocation).

## 1. Log in and create the database

```sh
npm install
npx wrangler login
npx wrangler d1 create siddesk
```

Copy the `database_id` it prints into the top-level `d1_databases` entry in `wrangler.jsonc` (replace
`00000000-0000-0000-0000-000000000000`). Then create the tables:

```sh
npm run db:migrate:remote
```

## 2. Set the salt

```sh
npx wrangler secret put HASH_SALT
```

Paste a long random string. It hashes visitor IPs for rate limits.

## 3. Deploy

```sh
npm run deploy
```

Wrangler prints your address, like `https://siddesk.<your-subdomain>.workers.dev`. Open it and set up a desk. Check
`/healthz`: it reports the version and whether AI and email alerts are on.

To test the live deploy end to end (it creates and then deletes a desk):

```sh
SMOKE_BASE=https://siddesk.<your-subdomain>.workers.dev SMOKE_SITE=https://a-real-business-site.example/ npm run smoke
```

## Optional extras

### Custom domain

In the Cloudflare dashboard: Workers & Pages › siddesk › Settings › Domains & Routes › Add custom domain.

### AI

Workers AI is on by default through the `ai` binding. Reading one site costs roughly 100 neurons with the default model,
so the free daily allocation covers about a hundred new desks a day; answering a question costs a few neurons. When the
allocation runs out, SidDesk falls back to rules without failing.

To use Gemini instead or as a backup, get a free key from Google AI Studio and run
`npx wrangler secret put GEMINI_API_KEY`. Set `AI_PROVIDER` in `wrangler.jsonc` to force one provider, or `none` to
turn AI off.

### Email alerts

1. Create a free [Resend](https://resend.com) account and verify a sending domain.
2. `npx wrangler secret put RESEND_API_KEY`
3. `npx wrangler secret put MAIL_FROM` (for example `SidDesk <alerts@your-domain.example>`)

Owners then get an email for each new request (spam excluded) at the address in their Settings.

### Turnstile

Create a Turnstile widget for your domain in the Cloudflare dashboard, then:

```sh
npx wrangler secret put TURNSTILE_SITE_KEY
npx wrangler secret put TURNSTILE_SECRET_KEY
```

Turnstile protects only the sign-up form. The agent page forms stay open so assistants can use them; they're protected
by rate limits, a honeypot field and spam rules instead.

## When a free limit is hit

- **Workers requests** (100,000 a day): Cloudflare returns an error page until the daily reset at 00:00 UTC.
- **D1 rows**: queries fail until the daily reset; pages show SidDesk's error page.
- **Workers AI**: the reader and question answering fall back to rules.
- **CPU (10 ms per request)**: very large websites may fail to read; owners can start from a blank profile. The Workers
  Paid plan removes this limit if you need it.
