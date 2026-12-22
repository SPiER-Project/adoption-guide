# The Adoption Guide's old address

One Cloudflare Worker, `spier-adoption-guide`, that redirects every request to
the same path at **https://guide.thespierproject.org**. It holds no copy of the
guide or the Implementation Guide.

Both sites are served by **GitHub Pages**, built and published by the `build` and
`deploy` jobs in [`deploy.yml`](../../.github/workflows/deploy.yml). This Worker
served them until 2026-12-22, and its `workers.dev` address is in links and
bookmarks nobody here can edit.

| Request | Answer |
| --- | --- |
| any path, with or without a query string | `301` to the same path and query at the new address |

In-app routes (`#/guide/...`) work too: a browser keeps the part after the `#`
when it follows a redirect.

## Working on it

```bash
npm install
npm run verify       # typecheck, lint, the toolchain gate, tests; offline
npm run dev          # build, then `wrangler dev`
```

It ships from `main` through the `cloudflare` job in `deploy.yml`; a local
`npm run deploy` refuses to run. Cloudflare's Workers Builds git integration must
stay disconnected, or it races that job.

## Retiring it

Once the old address gets little traffic (the Cloudflare dashboard shows
requests), remove this directory, its `cloudflare` job in `deploy.yml` and its
`guide` job in `web-lint.yml` in one change, lower the four-service floors in
`check-deploy-jobs.mjs`, `check-deploy-origins.mjs` and
`check-service-toolchain.mjs`, and then delete the Worker in Cloudflare. Deleting
it in Cloudflare first does not last: the next deploy re-creates it.
