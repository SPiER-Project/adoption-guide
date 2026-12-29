# The four Workers

the repo root's `npm run verify` covers none of them. Each has its own CI-gated verify;
the mock EHR has a CSS gate no CSS linter could provide, and the clinical Worker,
the one that serves Static Assets, runs the CSP gate.

## Three offerings, four deployables

The **IG**, the **Adoption Guide** and the **clinical product demonstration** are
three separate offerings. Both demos **pull from the IG**: the guide and the
clinical app read the same compiled artifacts out of
`packages/fhir-artifacts/generated/`, which is SUSHI's output from
`ig/input/fsh/`. Neither restates an artifact the IG defines; when they disagree
with it, the IG is right and the gates say so.

The **CDS Hooks service** is the fourth deployable and belongs to the standard
rather than to either demo — its URL is an integration contract an adopter
configures inside their own EHR.

| Offering | Host | Serves |
|---|---|---|
| Implementation Guide | GitHub Pages, https://guide.thespierproject.org/ig/ | the rendered IG |
| Adoption Guide | GitHub Pages, https://guide.thespierproject.org | the guide SPA |
| Clinical demonstration | `spier-clinical` (`services/clinical`) | the two SMART apps |
| CDS Hooks service | `spier-cds` (`services/cds`) | `/cds-services/*`, JSON only |

⚠️ The IG and the Adoption Guide share one site and are still two offerings —
one is the published standard, the other is a site explaining how to adopt it.
The fourth Worker, `spier-adoption-guide` (`services/guide`), is neither: it is
the guide's old address, and redirects to the new one.
The mock EHR (`spier-mock-ehr`) is not an offering at all: it is the demo host.

Moved out of `CLAUDE.md`, which keeps the commands and the rules and links
here for the reasoning. Every ⚠️ below is a defect that shipped: the paragraph
exists because something passed while checking nothing, or read correct-looking
and was false. See [`docs/internals/README.md`](README.md).

## All four deploy from `main` — since 2026-09-21

`.github/workflows/deploy.yml` carries a job per Worker: `clinical`, `cds`,
`mock-ehr` and `cloudflare` (the guide's old address). Each does its own checkout,
install and `wrangler deploy`, and none waits on the IG render; only `mock-ehr`
`needs:` another job (`cds`, whose Worker it binds). All four `npm run deploy` scripts refuse to
run outside CI.

⚠️ **`services/mock-ehr` was the fourth job for a day short of a month, and the
demo is what paid for it.** Its README said "this Worker is NOT deployed by CI"
and asked for a hand `npm run deploy` after any merge under that directory.
Eleven commits touched it between 2026-09-15 and 2026-09-20 and none of them
reached the host, so the live demo served a chart page from before the CDS
split: *Recommendations from SPiER* failed on every chart, and steps 3 and 5 of
`docs/mock-ehr-demo-script.md` could not be performed. Every gate was green the
whole time, because nothing in the repo could see a deploy that had not
happened. Worse, #558 had given all four services the same `test -n "$CI"`
guard the day before, so the README's own instruction had stopped working too —
the documented recovery from the defect was itself broken.

⚠️ **`scripts/check-deploy-jobs.mjs` holds it, and rule 3 is the load-bearing
one.** Five rules: every `services/*/wrangler.jsonc` declares a `name`; that
name appears in `deploy.yml`; some job both works in `./services/<dir>` **and**
runs a deploy there; every deploy step names a directory that exists; and the
scan fails when it reads fewer than four services or four jobs. Rule 3 exists
because rule 2 alone passes on a name typed into a comment — the same shape
`check-worker-csp.mjs` rule 3 was planted against, where a surviving `import
type` satisfied a gate that only looked for a mention. All five were planted
and watched go red.

⚠️ **And four more plants passed all five (2026-10-06)**, each a job that exists
and never ships: the deploy line commented out (`# run: npm run deploy` still
matched), `wrangler deploy --dry-run`, `if: false` on the job, and
`on.push.branches: [release]` — "ships from main" was the header's claim, not a
rule. YAML comments are now stripped first, a dry run fails, an `if:` on a
deploying job (unless `ALLOWED_JOB_GUARDS`, empty, names it) or on its deploy
step fails, and `on.push.branches` must include `main`.

⚠️ **The mock EHR's job needs `copy-fhir` even though its patients are not
generated.** The 14 Patients come from `packages/demo-population`, but
`src/validate.ts` globs the generated conformance resources and
`assertUsableIndex` throws on an empty index — at module load, so a Worker
built without the tree deploys cleanly and 500s on its first request.

## One toolchain, four services — shared since 2026-09-20

#387's "no npm workspaces" gave the repo one root install; the cost is that each
service carries its own copy of the Worker toolchain — eslint, typescript-eslint,
vite, vitest, `@types/node`, wrangler and `@cloudflare/workers-types`. Four
copies of a version range is four chances to fork, and they did: on 2026-09-20
two services were on `wrangler ~4.107.0` and two on `^4.0.0`, with a note in
`services/clinical/package.json` explaining a pin that by then described a state
that no longer existed.

⚠️ **`wrangler` and `@cloudflare/workers-types` are COUPLED inside a single
manifest, and that is what made the fork stick.** wrangler 4.135 declares a
`peerOptional` on `@cloudflare/workers-types` `^5.20260918.1`, so a manifest
asking for `wrangler ^4.135` *and* `@cloudflare/workers-types ^4` fails
`npm install` with ERESOLVE on its own — nothing about the sibling services is
involved, because each has its own install (#387). The bump is therefore two
lines per service, never one.

⚠️ **The note that recorded this got the mechanism wrong, and that is why the
pin outlived its reason.** `services/clinical/package.json` read "conflicts with
the 4.x line the *other two services* install", which describes a cross-service
constraint that does not exist and makes the fix sound like a four-way
negotiation rather than two lines in one file. So the pin stayed, and it held
**three HIGH advisories** open across two services (undici cross-user
disclosure, miniflare, sharp) for as long as it stood — the fix for all three
was the wrangler version the pin forbade.

The four now move together: `wrangler ^4.135.0` and
`@cloudflare/workers-types ^5.20260920.1` in every service, and a `//cloudflare`
note in each manifest saying so. ⚠️ **Until 2026-09-20 nothing enforced it** —
the note was the whole guard. `scripts/check-service-toolchain.mjs`
(`npm run check:toolchain` in every service's `verify`) now fails the moment
any two `services/*/package.json` devDependency maps differ, so "bump the set"
is a rule the gate holds rather than a sentence to remember.

⚠️ **Identical ranges were still four installs.** CI runs `npm ci` per service
from that service's own `package-lock.json`, and on 2026-10-06 the same
`^10.8.0` resolved to eslint 10.8.0, 10.8.0, 10.10.0 and 10.8.1 (typescript-eslint
8.65–8.70, globals and @types/node apart too) with the gate green. It now also
compares the version each LOCKFILE resolves for every devDependency, and any
`overrides`; the four were aligned the same day (eslint 10.10.0, typescript-eslint
8.70.0, globals 17.12.0, @types/node 22.20.3). Bump a tool in all four
services in one change, or the gate goes red. Its config rule also forbids an
object-form `alias:` and an eslint `rules:` override on top of the shared body —
both passed planted before.

⚠️ **The version ranges were the visible fork; the config files were the quiet
one.** Each service also carried its own `eslint.config.js`, `tsconfig.json`,
`vite.config.ts` and `vitest.config.ts` — twelve files meant to be identical.
They were not: the tsconfigs disagreed on `paths` (guide declared five aliases,
clinical one) and on `baseUrl`; `services/mock-ehr`'s vitest aliases used the
object form, which PREFIX-matches, while the others used the anchored
exact + prefix pair; `services/cds`'s vite config aliased a package it never
imported. None of it broke anything, which is exactly why it drifted. The
bodies live once now, in
[`packages/worker-tooling`](../../packages/worker-tooling/README.md): a
service's config file is a `defineConfig(...)` around an imported body, its
tsconfig is `"extends"` plus `include`, and the same gate fails a config that
stops importing the body, adds a local alias or `compilerOptions`, or lets the
tsconfig `paths` and the Vite aliases name different packages.

⚠️ **Nothing under `packages/worker-tooling` imports a dependency, and that is
the constraint #387 imposes, not a style.** A bare `import 'vite'` from a file
under `packages/` resolves against the ROOT install's Vite, not the service's;
so the eslint body takes its six dependencies as arguments, the vite/vitest
bodies return plain objects for the service's own `defineConfig` to type, and
the `.d.mts` files describe those objects structurally. Moving a `defineConfig`
call INTO the package would look tidier and silently build every service's
config from the wrong package versions.

## The guide's old address: a redirect, since 2026-12-22

In `services/guide/`:
```
npm install && npm run verify   # typecheck + eslint + check:toolchain + vitest
```
the repo root's `npm run verify` does NOT cover this package, but the `guide` CI
job does. It is offline: the Worker imports `deploy-origins.json` and nothing
else.

The guide and the rendered IG had two hosts from 2026-09-18, this Worker and
GitHub Pages. They have one now: Pages, on the project's own domain
(`guide.thespierproject.org`), which needed only a DNS record beside the
project's existing site. A Worker's custom domain needs the whole zone on
Cloudflare. The Worker keeps its name because that name IS the old URL, and it
answers every path with a 301 to the same path at the new one. `app.test.ts`
types the target host rather than importing it, so the file ever naming the old
host again (a redirect loop) fails.

⚠️ **Pages cannot send a `frame-ancestors` header**, so any site can frame the
guide. That is accepted: the guide holds no patient data, no session and nothing
a click could change. The clinical apps stay on a Worker, which can.

⚠️ **The custom domain is a repo setting, not a file.** `deploy.yml` asks
`configure-pages` for the base path before it builds, so setting or removing the
domain needs a re-run of the workflow; until that finishes the page loads assets
from the wrong path and renders blank. GitHub's cache can hold the old page for up to ten
minutes after that. If the domain is ever removed, `deploy-origins.json`'s
`guide` has to change with it.

In `services/cds/` — **the CDS Hooks service, on its own origin:**
```
npm install && npm run verify   # copy-fhir + typecheck + eslint + check:csp + vitest
```
⚠️ **This is where the catalog dependency went.** Card derivation imports the
catalog and the mappers, so this job needs the generated FHIR tree and a root
install — the inverse of the guide's.

⚠️ **It holds no demo patients, and asks the host for the whole record**
(2026-12-22). It used to ask for completed forms only, and to answer a call
without them from the bundled demo patient with the same id. The prefetch it
publishes is now the chart's own read table (`SLICE_READS`, the reads marked
`pathway`), the mock EHR answers that same table, and a call without the two core
reads is a 412. Any other missing read is named on the cards it bears on, as the
chart does. `services/mock-ehr/src/cdsMatchesChart.test.ts` compares the
host's cards with the chart's for every demo patient. It cannot see a
read whose loss changes no demo patient's cards (episodes, documents and
means-safety results today), so `service.test.ts` in `services/cds` pins the
published list of eight.

⚠️ **`SMART_LAUNCH_URL` is required and the invoke route 500s without it.** It
was derived from the request origin, which was true while one Worker served both
the API and the app and became false at the `apps/` split (#552): the cards'
intents target `/patient/assessments/*` and only `apps/clinical` registers
`/patient`. A test asserted the old behaviour and kept passing, because it
checked the link equalled the *request* origin — still true — and never that the
origin could route the launch. An assertion that encodes an assumption cannot
notice the assumption expiring.

In `services/clinical/` — **the newest one, and the one a real EHR frames:**
```
npm install && npm run verify   # typecheck + eslint + check:csp + vitest
```
It serves `dist-clinical` (`VITE_SURFACE=clinical`) and nothing else. Its
verify is the odd one out for a reason worth protecting: **no `copy-fhir`, no
web install.** This Worker imports nothing but `packages/worker-http` — it serves the
built bytes — so it runs offline in seconds. The day something here needs the catalog
is the day it grows the FHIR-cache dance the other two carry; until then, adding
it for symmetry buys a slower job and nothing else.

⚠️ **Its negative tests are the load-bearing ones.** `/cds-services` and `/ig/`
are served elsewhere, and both once shared a Worker with an app, so the failure
being guarded is someone copying a route across for parity — which would put a second CDS
endpoint on an origin `CDS_JWT_AUDIENCE` does not name, and ~4,000 files of
implementer documentation inside a clinician's app. They assert that the path
reaches the ASSETS binding **like any other path**, not that it 404s: under the
SPA fallback a miss is a 200 either way, so a 404 assertion would pass
vacuously. `services/clinical/README.md` has the table of what lives where.

⚠️ **One `frame-ancestors` policy, in `packages/worker-http/src/spaAssets.ts`.**
The clinical Worker is the one a real EHR frames, so a second copy of that
header, drifting, is a clickjacking surface. (The guide Worker was a second
caller until 2026-12-22.) `node scripts/check-worker-csp.mjs` runs from
`services/clinical`'s verify, scans the whole repo, and holds six rules:

1. **Liveness** — the shared module still sets the header. Without it the other
   four pass trivially against a module that does nothing.
2. **No second copy** — no source may put `content-security-policy` or
   `frame-ancestors` in a *string*: every `.ts/.tsx/.js/.mjs/.cjs` under
   `services/<name>/src` and `packages/worker-http/src` (the shared module
   aside), and no such header in `public/_headers`, the Static Assets header
   file both builds ship. (Only `.ts` under `services/` was read until
   2026-10-06.) Comments are stripped first: every Worker's
   prose legitimately discusses the header, and a gate that fires on its own
   documentation gets switched off inside a week — the lesson
   `check-core-boundary.mjs` already records.
3. **Every asset host uses it** — a Worker whose `wrangler.jsonc` declares an
   `assets` block must **value**-import `serveSpaAsset` or `withFrameAncestors`.
   ⚠️ The first version tested only for a mention of the package, and a planted
   defect passed it: deleting the `serveSpaAsset` import left `import type {
   SpaAssetsEnv } from '@spier/worker-http/spaAssets'` behind, which satisfied
   the match while the Worker attached no CSP at all. A type import is erased at
   build time; it cannot set a header.
4. **`not_found_handling: "none"`** on every such Worker. The shared module's
   explicit SPA fallback depends on a miss being a real 404; under `"single-page-application"` the binding answers every miss with
   index.html and a 200, so that branch is dead code and a dropped file comes
   back as HTML (#533 → #534). A wrangler edit is exactly how that returns.
5. **No wider override** — `PANEL_FRAME_ANCESTORS` may name only `'self'`,
   `'none'` and origins in `deploy-origins.json`, in the top-level `vars`
   **and every `env.<name>.vars`**. `check:origins` holds the top-level copy as
   well; an env-scoped `"*"` passed both until 2026-10-06.
6. It **fails when it reads nothing** — no `services/`, no asset host, or a
   missing shared module are all hard errors rather than a green count of zero.

⚠️ **Rule 3 also checks the helper is CALLED and that no source calls
`ASSETS.fetch` itself** (2026-10-06): a route answering straight from the binding
— `app.get('/x', (c) => c.env.ASSETS.fetch(c.req.raw))` beside the real one —
ships its bytes with no header, and the import-only rule passed it.

All five were planted and watched go red before the gate was trusted, and rule 3
is on this list in the form the plant forced rather than the form it was written
in.

In `services/mock-ehr/` — **the same deal, and it has a CSS gate of its own:**
```
npm install && npm run verify   # copy-fhir + typecheck + eslint + check:host-css + vitest
```
`npm run check:host-css` is this Worker's stand-in for stylelint's
`color-no-hex` and the root's `check:tokens`, neither of which can see it — its
pages are template strings inside TypeScript, with no stylesheet for a CSS
linter to read. Two rules: **no hex outside the `TOKENS` block** in
`src/hostChrome.ts`, and **every `var(--…)` resolves**. Both fail when they read
nothing, and the whole thing exists because the comment version had already
failed once: `hostChrome.ts` was extracted *from* `controlPage.ts` to give the
palette one definition, and `controlPage.ts` then hand-typed four of those hexes
in its own `<!doctype>` document for as long as it existed.

⚠️ **The pages' behaviour was invisible to every one of those tools, for the
same reason the CSS was.** Until 2026-09-20 each page's JavaScript was a string
inside its `.ts` builder — `chartScript()` alone was 408 lines of ES5 in a
template literal, with the page's values interpolated as `var PATIENT = ${…}`.
`tsc` did not type it, eslint did not read it, no test could import a function
from it, and the `innerHTML` concatenation the 2026-09-20 audit found (B11) had
lived there precisely because nothing looked. The three behaviours are
`src/client/{home,chart,settings}.ts` now — a browser project with a DOM `lib`,
built by `vite.client.config.ts` and served by the Worker at
`/client/<name>.js?v=<content hash>` — and the page hands its module its inputs
as a `<script type="application/json">` block. The same PR split the 1,185-line
`app.ts` into six route modules mounted at `/` with their full paths; the
tests, which drive `app.request()` against those paths, are what proved the
split changed nothing. `src/clientAssets.test.ts` fails a page that grows an
inline `<script>` again.

**The chart's cards follow the record, not the page load.** They were asked for
once, so after a screen was saved in the panel the chart still recommended that
screen until a reload. `/_admin/writes?patient=` now returns a `version`, a hash
of that patient's stored writes, and the chart asks for cards again when it
moves. ⚠️ Not `count`: closing an episode is a `PUT`, which changes the next step
and leaves the count and the types alone. The poll runs only while the panel is
open, so closing it checks once more. `tests/mockEhrChart.test.ts` runs the
whole client module in jsdom, because the defect was wiring; it sits in the root
suite because jsdom is a root dependency.

**The chart itself is the served record, and it refreshes by asking for itself.**
Everything but the problem list was drawn from the bundled record until
2026-12-23, so a saved PHQ-9 never reached "Recent results", even on a reload,
and the header said "Episode open" after the episode was closed. The page now
draws from `servableFor`, and when the version moves `client/chartRegions.ts`
fetches the page and swaps in three regions. The panel's frame is not one of
them. Do not add a browser-side renderer or an endpoint for one section: the
problem list had both, and it was the only section that moved. A saved result
differs from a bundled one (it claims a profile, and its `code.text` is the long
LOINC name), so test a chart change with what the real mapper emits.

## Hosted origins: one file, and the configs that repeat it

Until 2026-09-20 the five hosted origins — four `workers.dev` Workers and the
GitHub Pages site — were typed as literals in nine places across seven source
files, plus four `wrangler.jsonc` vars. Each rename found them one at a time:
`SMART_LAUNCH_URL` was derived from the wrong origin for a release after the
`apps/` split (`services/cds/README.md`), and `CDS_JWT_AUDIENCE` named the
adoption-guide Worker after the API had left it. They come from
`deploy-origins.json` at the repo root now, typed through
`packages/core/src/lib/deployOrigins.ts`, and `scripts/check-deploy-origins.mjs`
(`npm run check:origins`, in the root `verify`) holds the two places that
cannot import. It reads the apps' `index.html` too since 2026-10-06 — a stale
host in a `<link rel="preconnect">` passed before.

On 2026-10-19 the four Workers moved from a personal Cloudflare account
(`*.bbthorson.workers.dev`) to the SPiER account (`*.spier-project.workers.dev`).
Worker names stayed the same, so the service bindings did too; only the hosts
changed. What the move could NOT carry: the mock EHR's Durable Object state
(demo store, signing key — both re-created on the new account) and the Medplum
launch registration's redirect URIs, which are edited at Medplum, not here.

⚠️ **The first deploy to the empty account failed, and the fix is now in
`deploy.yml`.** CDS binds `spier-mock-ehr` (`CLIENT`) and the mock EHR binds
`spier-cds` (`CDS`); Cloudflare refuses to deploy a binding whose target does
not exist (`code: 10143`), so on a fresh account each job failed waiting for the
other, and re-running changed nothing. The `cds` job now asks the API whether
`spier-mock-ehr` exists. On a 404 it deploys from
`scripts/cds-bootstrap-config.mjs`'s copy of the config with `services` removed,
`mock-ehr` (which `needs: cds`) deploys against it, and `cds-bind` re-deploys
CDS with the real config. Any status but 200 or 404 fails the job instead of
guessing. The window without `CLIENT` is minutes, and CDS still runs in it: the
binding is optional, but the mock EHR's tokens cannot be verified until
`cds-bind` lands. An adopter deploying to their own account gets the same path.

⚠️ **Two importers read the JSON relatively, deliberately.**
`packages/worker-http/src/spaAssets.ts` builds `DEFAULT_FRAME_ANCESTORS` from
`origins.mockEhr`, and `services/guide/src/index.ts` builds its redirect from
`origins.guide`; neither should depend on the domain layer. The
gate's rule 1 forbids the literal either way, so a relative import is the only
form left to a module in that position.

⚠️ **`wrangler.jsonc` cannot import, so its copies are checked, not derived.**
`services/cds` carries four (the SMART launch URL, the JWT audience, the trusted
issuer, the JWKS URL) and each must equal an origin in the file or a path under
one. A blank `PANEL_FRAME_ANCESTORS` in an asset Worker means the code default
(`'self'` + the mock EHR); a non-blank one may admit only `'self'`-style
keywords and origins from the file, because the clinical Worker's header is a
clickjacking surface and "it is config" is not a reason to let an unknown host
through it.

⚠️ **The mock EHR's SMART registration is built from the file.** Its
`DEFAULT_REDIRECT_URIS` (`services/mock-ehr/src/smart.ts`) takes the one hosted
SMART origin, `clinical`, from `deploy-origins.json`, plus the localhost dev
ports. The guide's origins left the list on 2026-12-22: it runs no SMART session.
`/authorize` refuses an unregistered `redirect_uri` outright, so an origin
missing there fails at the first launch rather than silently.

On 2026-12-22 the `pages` key went: the Pages site became the guide's own domain,
so `guide` names it. The gate's host pattern now covers subdomains of
`thespierproject.org` and not the bare domain, which is the IG's canonical base.

⚠️ **The mock EHR is deliberately NOT styled like SPiER**, and that is a demo
claim rather than a preference. Its pages say *"Everything below this bar is
drawn by SPiER, not by the host"*, so the host is slate and steel and SPiER's
plum appears in exactly one role — `--guest-brand`, on the `.guest__title`
wordmark above a frame SPiER drew. A host control tinted with it puts the guest's
colour on the host's button, on the page whose whole subject is which pixels
belong to whom. `services/mock-ehr/README.md` § *The look of the host* has the
reasoning, including why `hostChrome.ts`'s original argument for matching the app
was reversed.
⚠️ **That label was raspberry until 2026-09-23**, a week after the app retired
raspberry. The one colour whose job is to say "this is SPiER" was one SPiER no
longer used, and no gate could see it: `check:host-css` checks that a colour is
defined once, not that it is the right one. `app.test.ts` now fails any host
page carrying the old hex.

⚠️ **On screen the host is Northfield Health** (`PRODUCT_NAME` in
`hostChrome.ts`): the app bar's wordmark, the front door's heading, and every
tab title, which `page()` suffixes so no page can leave it out. Before this it
had no name, and its bar read "SPiER mock EHR", introducing the host as part of
SPiER. "Mock EHR" stays the engineering name for routes, this directory and
these docs; renaming it would be churn. `app.test.ts` requests every host page
(derived from the demo patients, not sampled) for the title, and asserts
`page()` is the only document emitter in `src/`, because a hand-rolled page
could carry any title and still pass.



## Notes moved from `CLAUDE.md`'s Workers section (2026-09-20)

⚠️ **The CDS API left the guide Worker on 2026-09-20** (`services/cds`,
`spier-cds`). Two smells drove it: `CDS_JWT_AUDIENCE` was pinned to the
*adoption-guide* Worker's URL — a service's audience should be its own identity
— and every guide deploy redeployed the endpoint. `services/clinical` carries a
NEGATIVE test that it hosts no `/cds-services`.

⚠️ **`CDS_JWT_ENFORCE` is `require`, and the mock EHR is the registered
client.** It ran in `warn` from #147 to 2026-09-20 — `warn` verifies, logs the
failure and proceeds, so an endpoint in `warn` with no caller that can sign is
an open compute endpoint with a log line. What made `require` possible is that
`services/mock-ehr` became an actual CDS Client: it signs ES384 with a key held
in its Durable Object, publishes the public half at `/.well-known/jwks.json`,
and its chart page reaches the service through the host rather than from the
browser — a browser that could sign would be a browser holding the host's
private key.

⚠️ **The interop test lives in `services/cds` and imports the mock EHR's real
minting code**, because neither service's own suite can see a mismatch: the
mock EHR can mint a token the service rejects, and each side's tests pass
identically. ⚠️ The Sandbox and a tokenless `curl` now get 401; that is
correct, and the guide page says so. See `services/cds/README.md`.

⚠️ **`services/clinical` is the Worker a real EHR frames, and that decides
three things about it.** It serves `dist-clinical` (`VITE_SURFACE=clinical`)
and nothing else — no `/cds-services` (cards come from `buildCdsCards`
in-process, and the published endpoint is its own Worker) and no `/ig/`.
`src/app.test.ts` asserts both as negative tests, because "someone copies a
route across for parity" is the failure. The mock EHR frames **this** Worker,
not the guide one (`DEFAULT_PANEL_BASE_URL` in `services/mock-ehr/src/env.ts`).

⚠️ **The rendered IG is put at `/ig/` by CI and nothing else.** `deploy.yml`'s
`build` job nests the IG Publisher's render into `dist/ig`, writes the
under-development notice into that copy, writes a redirect for each IG page that
moved to the guide (`scripts/lib/ig-redirects.mjs`), and uploads the whole site
to Pages.
Cloudflare's **Workers Builds** git integration is disconnected on purpose
(2026-09-18): reconnecting it races a second deploy against the Actions one.

⚠️ **The mock EHR's favicon is its own, too.** The host serves a slate
record-card mark from `/favicon.svg` (`FAVICON_SVG` in `hostChrome.ts`, a
Worker route because there is no Static Assets binding). Two tabs carrying the
same plum icon read as one product, which is the impression the whole host
palette exists to prevent — so its colours are `var(--chrome…)`, resolved out
of `TOKENS` at module load rather than typed, and `check:host-css` holds them
to the same one-definition rule as the pages.

⚠️ **An embedded activity gets a VIEWPORT; never size a guest frame to its
content.** Both the chart's dock and the front door's caseload frame are fixed
heights that the guest scrolls inside. The panel's own chrome is
`position: fixed` — the code drawer, the FHIRcast notice — so a frame sized to
its content strands that chrome below the fold. Three attempts at a content
height are on the record in `services/mock-ehr/src/chartPage.ts`; read them
before trying a fourth.

⚠️ **A framed launch is minted at RUNTIME, never baked into the markup.** Both
frames ship `src="about:blank"` and POST to `/_admin/launch`. A launch URL in
server-rendered HTML is a context minted at cache time and handed to whoever
loads the page next; `chartPage.test.ts` asserts no absolute iframe `src`.
