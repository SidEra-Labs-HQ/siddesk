# Security policy

## Reporting a problem

Please report security problems privately, through GitHub's private vulnerability reporting:
[report a vulnerability](https://github.com/SidEra-Labs-HQ/siddesk/security/advisories/new) (or open the **Security**
tab of this repository and choose **Report a vulnerability**). Please don't open a public issue, pull request or
discussion about it.

SidEra Labs publishes no email address, so this is the private route. There is no bug bounty.

A good report says:

- what you found, and where (a route, a file or a tool name);
- how to reproduce it, step by step, ideally against your own local copy (`npm run dev`);
- what someone could do with it.

When a fix is out, we publish a security advisory and credit you, unless you'd rather not be named.

## Supported versions

Fixes go into the latest release only. If you run your own SidDesk, update to it.

| Version | Supported |
|---|---|
| 1.0.x | Yes |

## In scope

The code in this repository, deployed as the docs describe:

- Getting into a desk without its private link, or keeping access after the link was replaced.
- Reading or changing another desk's profile or requests.
- Cross-site scripting in any page SidDesk serves, including through profile text, request text or text read from
  a website.
- Cross-site request forgery on owner actions.
- Making the website reader fetch private, local or internal addresses.
- Getting past the per-visitor rate limits from a single IP address.
- Leaking private links, visitors' IP addresses, or the details in requests.
- Prompt injection that makes SidDesk publish something the owner didn't approve, take an action, or reveal anything
  beyond the business's public profile.

## Out of scope

- Testing a SidDesk server without its operator's permission. Run your own copy instead: it takes a few minutes
  (see the README).
- Denial of service by sheer volume, and using up a server's free-tier quotas.
- Getting around rate limits with many IP addresses. The limits are per address by design, and the per-desk daily cap
  is the backstop.
- Spam that gets past the spam rules, or an AI answer that is badly worded but built from the business's own profile.
  Open a normal issue for these.
- Anything that needs a desk's private link. Whoever holds the link controls the desk: that is how sign-in works.
- Problems in Cloudflare, Resend, Google's Gemini API or a browser's WebMCP support. Report those to them.
- Missing headers or best practices with no way to exploit them.

## Running your own SidDesk

- Set `HASH_SALT` to a long random secret. Without it, visitor IP hashes use a fixed salt that anyone can read in the
  code.
- Never set `ALLOW_LOCAL_FETCH` outside local development. It lets the website reader fetch `localhost`.
- Keep API keys in Wrangler secrets (`npx wrangler secret put NAME`), never in `wrangler.jsonc`.
- If an owner thinks their private link has leaked, they should replace it in **Settings**. The old link and every
  browser signed in with it stop working at once.
