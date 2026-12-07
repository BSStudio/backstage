# Short link worker

Serves the studio's short links. A request to `bsstudio.hu/s/<slug>` is answered with a 302 to whatever Backstage last published for that slug into Workers KV.

It is deliberately independent of Backstage: the redirect has to keep working during a deploy, a Postgres restart, or a Backstage outage, because the short URL is already printed on a poster. Backstage is the control plane — it decides what a slug points at and writes it into KV — and nothing in the request path touches it.

Plain JavaScript on purpose. The repository's `tsconfig.json` includes `**/*.ts`, so a TypeScript worker here would be typechecked by the root `pnpm typecheck` under the Next.js `lib` and module resolution, and a local `tsconfig.json` would not displace that. `.js` avoids pulling `@cloudflare/workers-types` into the root dependency list for twenty lines of code, and wrangler is kept out of it too: `pnpm wrangler` runs a pinned version through `pnpm dlx`.

## Cloudflare setup, once

`wrangler.jsonc` names the namespace, the dataset and the route; the rest is set in Cloudflare, and nothing in the app can detect that it is missing.

1. **KV namespace.** Its id is in two places that have to match: `wrangler.jsonc`, which the worker reads links from, and `CLOUDFLARE_KV_NAMESPACE_ID`, which Backstage publishes them to. The id is an opaque identifier, not a credential; it is useless without an API token.
2. **Analytics Engine dataset.** Nothing to create — the dataset named in `wrangler.jsonc` appears the first time the worker writes to it.
3. **Route.** The `routes` entry in `wrangler.jsonc`, `bsstudio.hu/s/*`, attaches the worker to the website's own domain, so that record has to be proxied through Cloudflare. Only requests under `/s/` run the worker; the rest of the site goes to its origin as before and does not count against Workers usage. A website page under `/s/` becomes unreachable. The prefix is also `PREFIX` in `index.js` and the path of `SHORT_LINK_BASE_URL` in Backstage, so the three change together.
4. **Workers Builds.** Connect the `bss-short-links` worker to this repository, set its **root directory** to `short-link-worker/` and its **build watch paths** to `short-link-worker/*`, so a push that touches nothing here does not redeploy. Set the build variable `SKIP_DEPENDENCY_INSTALL` to `1`, since the worker has no dependencies, and turn off **Enable Preview Builds** under **Branch control**, or other branches are built too. No API token is needed anywhere in GitHub — Cloudflare pulls the repository itself, which is the whole reason this is not a workflow.

Backstage needs its own, narrower token — **Workers KV Storage: Edit** plus **Account Analytics: Read** — in `CLOUDFLARE_API_TOKEN` in its environment, beside `CLOUDFLARE_KV_NAMESPACE_ID` and `CLOUDFLARE_ANALYTICS_DATASET`. See `.env.example`.

## Deploying

Cloudflare Workers Builds watches this directory and deploys on a push to `main`. There is no workflow and no deploy token in GitHub: a workflow would need an API token with Workers Scripts: Edit, which is far broader than the KV-only token Backstage holds, and Cloudflare can read the repository on its own.

A build that fails leaves the previous version serving, so a broken config means the update does not land rather than the redirect breaking.

To deploy by hand, with a token in your own environment that has Workers Scripts: Edit on the account and Workers Routes: Edit on the `bsstudio.hu` zone, since the deploy attaches the route:

```bash
pnpm worker:deploy
```

## Locally

```bash
pnpm worker:dev
```

`wrangler dev` serves the worker against a local KV namespace, which starts empty — seed a key to exercise a redirect:

```bash
pnpm wrangler kv key put --config short-link-worker/wrangler.jsonc --local --binding LINKS gala https://example.com
```

then open `http://localhost:8787/s/gala`.

## What it answers

| Request | Answer |
| --- | --- |
| `/s/<slug>` with a key in KV | 302 to the stored URL |
| `/s/<slug>` with no key | 404, `Nincs ilyen rövid link.` |
| `/s/` | 302 to bsstudio.hu |
| Anything outside `/s/` | 404 — the route never sends one, but `wrangler dev` and the `workers.dev` address do |

**302, never 301.** A browser caches a 301 indefinitely, so retargeting a slug would leave that visitor going to the old URL forever.

A slug is lowercased before the lookup, matching what Backstage stores, and a trailing slash is trimmed so `/s/gala/` and `/s/gala` are the same link.

The visitor's query string is carried over to the target, so a QR code printed as `/s/gala?utm_source=plakat` reaches the page with it. Where the stored URL already names a parameter, the stored value wins.

## Clicks

Each redirect writes one Analytics Engine data point keyed on the slug, which is what fills the click column on `/admin/short-links`. Only GET requests count, and not those whose user agent names a bot, crawler or link preview: chat apps fetch a URL the moment it is pasted, which no one clicked. `writeDataPoint` returns immediately and the runtime writes in the background, so the redirect never waits on it, and a failure there cannot fail a redirect.

Counts are read back with `SUM(_sample_interval)`, not `COUNT(*)` — Analytics Engine downsamples on both read and write, so a plain count under-reports. Retention is Cloudflare's, so these are a live reading rather than a stored total.

## Why KV rather than D1

A redirect is one key lookup at the edge, which is exactly what KV is for. D1 would be strongly consistent and could hold a click counter in the same row, but it has a single-region primary and would add latency to every redirect. KV writes are eventually consistent — a new or retargeted link can take up to a minute to reach every location, which is the one cost worth knowing about.
