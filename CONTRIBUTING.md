# Contributing to SidDesk

Thanks for helping. SidDesk is small on purpose: one Cloudflare Worker, one D1 database and no runtime dependencies.
Please help keep it that way.

## Set up

You need Node.js 22.19 or later (the version of Wrangler in this repo needs it) and npm. You don't need a Cloudflare
account to work on SidDesk locally.

```sh
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run dev
```

Open http://localhost:8787. To try the website reader, paste `http://localhost:8787/demo/maple-street-dental/`, a
made-up dental practice served from `public/demo/`. `.dev.vars` sets `ALLOW_LOCAL_FETCH=1`, which lets the local
server read its own demo site.

Local development runs Wrangler's `dev` environment, which has no Workers AI binding (that binding always needs a
Cloudflare login). So the reader and the question answering use rules only, unless you add a free `GEMINI_API_KEY`
to `.dev.vars`.

## Checks

```sh
npm run typecheck   # TypeScript, strict mode
npm test            # unit tests (Vitest)
npm run smoke       # end-to-end, against the running dev server
```

`npm run smoke` creates a desk from the demo site, signs in, edits and publishes it, uses every surface (page,
`llms.txt`, JSON-LD, WebMCP script, tool API, MCP), checks the inbox and the rate limit, then deletes the desk. Run it
before you open a pull request that touches routes, pages or tools.

CI runs the typecheck, the unit tests and a dry-run build (`npx wrangler deploy --dry-run --outdir dist`) on every
pull request to `main`.

## Where things are

[docs/architecture.md](docs/architecture.md) explains the modules and how data flows through them. In short:
`src/lib/` holds the logic, `src/surfaces/` is what AI agents see, `src/owner/` is what business owners see, and
`src/index.ts` routes requests.

## Style

- TypeScript in strict mode. No runtime npm dependencies: the Worker uses web APIs and Cloudflare bindings only.
- Keep logic pure where you can, as in `extract-core.ts`, `intake.ts`, `profile.ts` and `owner/form.ts`, and test it
  without a Worker runtime.
- Build HTML with the `html` template in `src/lib/html.ts`. It escapes every value. Use `raw()` only for HTML you
  built yourself.
- No inline scripts, inline styles or event-handler attributes: the Content-Security-Policy blocks them. Browser code
  goes in `public/assets/`.
- Each tool is defined once, in `src/lib/tools.ts`. The WebMCP script, the MCP endpoint and the JSON API all read
  that list, so they can't disagree.
- The business profile is the single source of truth. New public output should be generated from it, not stored
  separately.
- Schema changes go in a new numbered file in `migrations/`. Never edit a migration that has shipped.
- Everything must keep working with `AI_PROVIDER=none` and on Cloudflare's free plan. AI can help, but rules come
  first, and nothing a model writes goes public until the owner has seen it.
- SidDesk never books, confirms or charges anything. Tools send requests, and owners reply.
- Write user-facing text in plain words and short sentences, like the rest of the app. No hype, no emoji.

## Pull requests

- One change per pull request, with a short note on what it changes and why.
- Add or update tests for behaviour you change.
- Update the README or `docs/` when behaviour, routes or configuration change, and add a line under `Unreleased` in
  [CHANGELOG.md](CHANGELOG.md).
- Work through the checklist in the pull request template.

## Bugs and security problems

For a bug, open an issue with steps to reproduce. For a security problem, report it privately as
[SECURITY.md](SECURITY.md) explains. Please never paste private links, API keys or customers' details into an issue.

By contributing, you agree that your work is released under the [MIT license](LICENSE), and you agree to follow the
[code of conduct](CODE_OF_CONDUCT.md).
