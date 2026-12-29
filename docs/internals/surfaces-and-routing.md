# Surfaces and routing: what each surface may hold, and how the routes prove it

The Adoption Guide explains; the mock EHR holds patients and launches; the two
SMART apps are what gets launched. `CLAUDE.md` states those divisions as
rules. This file holds the decisions behind them, the dates they were settled,
and what each gate over them can and cannot see. Every ⚠️ below is a defect
that shipped. See [`README.md`](README.md).

## The guide does not configure (settled 2026-09-15)

The Adoption Guide's "Configure" group is gone, and with it the last guide
section that wrote state another surface read. Tool Configuration lives at
**`/settings`**, a page of the SMART app — which instruments a deployment
offers is a fact about SPiER's own deployment, not about the EHR (the EHR never
sees the tool catalog; its `/metadata` capability profile is the different,
genuinely EHR-side fact). CDS Service stayed in the guide: it configures
nothing, and it is the third thing that runs the pathway beside the two apps —
which is the group it is in since 2026-09-17.

⚠️ **`/settings` still does nothing in panel chrome**, and that is load-bearing
rather than unfinished — `apps/clinical/src/lib/toolEnablement.ts` has the four
reasons, one of which the "Configure" move retired. Read it before wiring the
preset into the panel.

## The guide's sidebar has four groups, and they are a claim about kind

`GUIDE_GROUPS` (`apps/guide/src/data/guideSections.ts`) is **The standard**
(Care Pathway, Tools, Data Dictionary — published artifacts and the contract
over them), **The applications** (Provider App, Population Dashboard, CDS
Service — the three things that run it), **Evaluate** (Adoption Rubric) and
**Reference** (Why SPiER — the argument for the project, read once). The fourth
group arrived on 2026-09-20 with the Overview rewrite, which cut the front door
from 1,716 words to about 300 and had to put the essays somewhere; the UX audit
proposes moving the Data Dictionary and the two evaluation pages in beside it,
which is a later change because it moves published paths in the sidebar.
`GUIDE_SECTIONS` must stay **grouped-contiguous** in that order, because the
pager walks it linearly; `guideSections.test.ts` pins that, plus the
subsection rules below.

⚠️ **A page under `/guide` that is not in that file is checked by nothing** —
`check:guide-boundary` and `check:catalog` both derive from it. A page that is
reachable but should not be a sidebar row or a pager step is declared as a
**`subsections` entry** on its owning section, whose `path` is the FULL
sub-path (`tools/readiness`, never `readiness`) because both gates build
`/guide/${path}`. Adoption Readiness renders one row per catalogued
instrument entirely from the catalog, so it is a view of Tools rather than a
peer of it; The published protocol (`pathway/protocol`, 2026-09-20) is the
Care Pathway's artifact rendered in full — spine, gates, provenance, JSON — for
the implementer, while `/guide/pathway` itself explains what a pathway does and
lets a reader try one (adoption-guide UX audit §4.2); SPiER and Zero Suicide
(`pathway/zero-suicide`, 2026-12-29) maps the stages onto that framework and
came from the IG; and the tool page
(`tools/:toolRef`, 2026-09-20, audit §4.3) is one page per catalogued tool with
its form in front. A subsection gets the drill-in header from
`resolveGuidePath`, which checks subsections BEFORE sections because both
prefix-match.

⚠️ **A subsection may be PARAMETERISED, and it may be a SIBLING of the layout.**
The tool page is both: `/guide/tools/TL-0NN` draws its own `PageHeader` naming
the tool, so it cannot sit under the layout that would draw a second one, and
it is registered as `<Route path="/guide/tools/:toolRef">` beside the layout.
`check:guide-boundary` and `check:surface` resolve a declared path's component
by matching the route tag, so both accept an optional `/guide/` prefix; without
that, a sibling declared in the file was reported as "no route element found" —
the right failure for an undeclared page and the wrong one for a declared
sibling. `resolveGuidePath` never matches a `:param` literally and falls back
to the owning section, which the tool page never asks anyway.

## The guide explains and hosts; the mock EHR holds and launches (2026-09-09)

`/patient/chart` and `/population` are **redirects to guide pages that explain
the two SMART apps** (`/guide/provider-app`, `/guide/dashboard`); the apps
themselves answer on `/patient/record` and `/population/caseload`. See
[`docs/plans/archive/embedded-panel-smart-launch.md`](../plans/archive/embedded-panel-smart-launch.md)
§6.3, *"The explainer is the page, and the app is a launch"*.

⚠️ **An explainer is a `guideSections.ts` entry, and that is load-bearing** —
`check:guide-boundary` derives the guide's page set from that list, so "an
explainer holds no patient data" is gated rather than merely intended. A
hand-rolled route outside the list would be unchecked.

⚠️ **Renaming either app route needs the redirects too.** `check:catalog`
covers the catalog's launch paths and the panel's landing route;
`check:surface-links` RULE 2 checks every redirect's target against its OWN
app's table (moved there from `check:catalog`'s union check on 2026-10-06) —
so a rename that strands a `<Navigate>` fails. What still nothing can see is a path that *resolves* but now lands
on the explainer rather than the app — that class needs a grep.

## A shared view holds no route literal; the app supplies its links (2026-09-20)

⚠️ **The apps split made every guide link into the clinical app dead, and the
grep above was pointed at one surface.** `check:surface-links` walked only
`apps/clinical`; on the guide, 33 launch buttons, 34 readiness rows, "View in
chart" after every submit, the recorders' cross-links, the try page's up-link
and seven redirects all fell to the catch-all and landed on the Overview,
silently, for a day. Found by the adoption-guide UX audit
([`docs/plans/archive/adoption-guide-ux-audit-2026-09-20.md`](../plans/archive/adoption-guide-ux-audit-2026-09-20.md) §1.1).

The rule that came out of it: **a view rendered by both apps holds no route
literal.** `SurfaceLinksContext`
(`packages/tool-views/src/context/SurfaceLinksContext.ts`) carries the parent
page, the chart, the registry and a slug → route function; `apps/clinical`
provides its own (`apps/clinical/src/surfaceLinks.ts`, routes read from the
catalog's launch paths) and the guide provides its own
(`apps/guide/src/data/surfaceLinks.ts`: Tools as parent, no chart, no registry,
and for a tool the page of the tool that launches it — `/guide/tools/TL-0NN`,
resolved by `data/toolForms.ts`, with `?form=` where a tool has several). The
hook **throws** outside a provider —
a default would have to name one surface's routes, which is the defect in a
different file. A recorder links another view with `<LaunchLink slug="…">`,
and renders plain text where the surface has no route for it.

- On the guide, "launch" means the guide's own tool page; the clinician's
  launch is the Demo EHR's to offer, and every tool page says so with one
  outbound button.
- A published path whose home is now the other app is a **cross-origin hop**
  (`apps/guide/src/components/ClinicalRedirect.tsx`, origin from
  `deploy-origins.json`), never a `<Navigate>` — the router cannot reach
  another origin, and a `<Navigate>` into it resolves to the catch-all.
- `check:surface-links` walks **both** apps against their own tables and reads
  the `…href:`/`…Href:` property form, which is where each app's `SurfaceLinks`
  literals sit. It cannot see a computed target, and the guide's forty tool
  links are; `check:tool-view-routes` pins the form slugs, and
  `PatientJourney.test.tsx` asserts one link per catalogued tool.
- ⚠️ **It also reads the content modules' inline link markup — the link text
  in square brackets, the route in parentheses — and that
  form was added because the links moved** (2026-09-20). The Overview's
  navigation was four lens cards with an `href:` property, which the gate read;
  the copy rewrite replaced them with three reader doors whose links are
  written inline in `apps/guide/src/content/overview.ts`. A planted
  `/guide/pathwayy` passed green. Six links on the front door — the only
  navigation a first-time reader is offered — were unwatched for the length of
  one commit.

## A record is a page, and it has one address (2026-09-22)

Every row on the care pathway's stage rows and on *What's on file* said what
was recorded, how it stood and when — and nothing opened. A clinician could read
that a PHQ-9 was completed on Jul 31 and not one answer to it, not the score it
came to, and not what it left on the chart. **`/patient/on-file/:recordKey`** is
the row opened: the instrument's questions with the answers given to them, the
value and interpretation a result carries, the steps of a plan, and the join
between a completed form and what it produced, in both directions.

- **A page, not an expanding row.** The two lists are two components, so a row
  that expands would exist twice — and a nine-question form opening inside a
  470px stage node pushes every stage under it off the screen. A deep link into
  *What's on file* was the third option and answers nothing: that page lists the
  same three columns.
- **Its trail names both ancestors: Care pathway / What's on file.** It shipped
  with a single `up` arrow at the list, and that was wrong twice over within the
  day — the arrow form is what #581 retired (`up` is "a back button wearing a
  trail's clothes"), and the stage rows moved onto the chart itself, so a reader
  who opened a record from one was sent back to a list they had never visited. A
  trail names where the record SITS instead of guessing which door was used, so
  neither entry point gets the wrong answer. ⚠️ Dropping `up` is safe in the
  panel because `.panel-shell .page-header__eyebrow:not(:has(a))` keys on a link
  rather than on the back-arrow — checked, not assumed.
- ⚠️ **One record, one address.** `apps/clinical/src/lib/recordKeys.ts` is the
  only thing that builds the path, and both lists call it — a second builder is
  the same record with two URLs and two histories. The key is `kind-id` and is
  never parsed: the page recomputes it for every artifact and compares, so an id
  containing the separator costs nothing. The kind is the clinician's word for
  the resource type, because the resource type is the one thing this surface may
  not say.
- ⚠️ **The record is resolved against `useOnFileGroups`**, not against the
  patient buckets, so "everything on file" means one thing. A row the list shows
  and the page cannot open — or the reverse — is the failure that rule prevents.
- ⚠️ **`check:surface-links` cannot see any of these links**: the target is
  computed, which that gate states as its own blind spot. The reachability is
  pinned in `apps/clinical/src/pages/PatientRecord.test.tsx` instead — every row
  has an address, every address resolves to the row it came from, and the rail's
  addresses are the list's. Planting a kind mismatch in one list reports exactly
  that.
- ⚠️ **The page has two budgets and the second is the real one.** 180 of its
  words on the measured record are the PHQ-9's nine questions and the nine
  answers to them, so a whole-page cap moves with whichever record is measured.
  `RECORD_CHROME_CAP` in `apps/clinical/src/pages/pageLength.test.tsx` counts
  what is left — the trail and the section headings, eleven words — and says
  the thing the page was built on: it frames the record and explains nothing.
  Same shape as the caseload's `CHROME_CAP`, and for the same reason.
- ⚠️ **Its chunk carries the 18 Questionnaires**, because the question text
  lives on the Questionnaire and not on the response. That is fine and it is
  also the whole of `check:eager-forms`: the page is `lazy()` in the route table
  exactly like the fillers, and nothing eager may import
  `apps/clinical/src/lib/recordDetail.ts`.

## The clinician-facing app shows no raw FHIR; the guide does

One invariant, one gate point: `InspectContext`
(`packages/tool-views/src/context/InspectContext.ts`) defaults to **false**,
and only the `/guide` layout and the guide's tool pages turn it on.
`FhirJsonViewer` and `CodeDrawer` return `null` without it, and the **three**
call sites that would otherwise leave an empty wrapper behind check it too:
`PatientDocuments`' disclosure row, `PatientPathway`'s `.cds-card-json`, and
`CarePlanDisplay`'s JSON toggle and download. An empty wrapper is its own
defect — a disclosure that opens onto nothing reads worse than no disclosure.
The tool page's "FHIR examples" drawer wraps the viewer too, and needs no check
because the page PROVIDES inspection in the same file — the wrapper `ToolDetail`
used to be, safe only by its one caller's route, is gone with the accordion
([`tool-views.md`](tool-views.md) §3). The six files that
check for themselves are `FhirJsonViewer`, `CodeDrawer`, the three above and
`PathwayCodeDrawer` (the pathway's FHIRPath gates and canonical URLs, which
used to print inline on the clinician's panel — 2026-09-20) —
`grep -rl useInspect apps packages` is the list.

⚠️ **A FOURTH axis, not chrome mode, build surface or data source.** A
standalone `/patient/record` browse is still the clinician's app; the public
demo is the `demo` surface and is exactly where the app most needs to look
production-grade. The reasoning is beside the context, not restated here.

⚠️ **The leaf gate cannot see a component that does its own
`JSON.stringify`** — `CarePlanDisplay` did, and was missed by the plan's
inventory, which was built by listing `FhirJsonViewer`'s call sites.
**`check:fhir-render` derives that list instead**, so this is a gate rather
than a thing to remember: serialize a resource or render a `<pre>` and you must
have asked `useInspect()`. It covers the prose too ([`tool-views.md`](tool-views.md) §4).

⚠️ **No gate reads a string core builds at runtime, and the chart's error
banner printed one for its whole life.** `dataSourceError` was the thrown
message — "Writeback failed — no resource was created. QuestionnaireResponse:
Failed to create QuestionnaireResponse — HTTP 422: …", or fhirclient's status
line with the server's OperationOutcome appended — rendered verbatim on the
care pathway and *What's on file* until 2026-10-07. `check:jargon` reads this
app's literals; the message was assembled in `SmartDataSource`. It is now a
`DataSourceFailure` (`packages/core/src/lib/dataSource/failure.ts`): a `kind`
the view layer words in `DataSourceErrorNotice`, and the original as
`detail`, which nothing on the clinical surface renders — not even behind
`useInspect()`, which is never on there (the scorecard's first fix of the same
leak was that dead branch). The rule for the class: **an error or outcome that
reaches the clinician from core carries a code, and the app words the code.**
`apps/clinical/src/pages/dataSourceError.test.tsx` mounts the real provider
over fhirclient's real `HttpError` and drives every kind; a new path into
`dataSourceError` needs a case there, or nothing sees it.

⚠️ **A refused read is not an empty list, and thirteen of the chart's fifteen
reads used to make it one.** Only the two `core` reads fail the chart; until
2026-12-22 every other failure was caught as `[]`, so a site that withheld care
plans had each chart recommend a safety plan the patient already had, the
caseload said "No open episode" about episodes nobody had read, and a positive
screen opened a second episode beside the first. A failed read is now named on
`PatientSlice.unread` and worded once, in `packages/core/src/lib/unreadRecords.ts`.
The rules: **a step whose record was refused is still shown, and says it may
already be done**; "nothing is due" and "screen this patient" are withdrawn when
the chart itself could not be read; a recorder passes `WorkflowForm` the reads it
shows or decides from. Anything new that says "none" has to ask `unread` first.
Nothing gates that; `apps/clinical/src/pages/unreadRecords.test.tsx` holds the
screens that do today. What it does not fix: a measure or alert over a refused
read is still computed, under a notice that says counts may be wrong.

⚠️ **The launch printed one too, on the first screen a launched clinician
sees, and so did the pathway.** The same day, `SmartLaunch` and `SmartRedirect`
still rendered `err.message` from fhirclient — "403 Forbidden\nURL: …" with the
server's `error_description` or OperationOutcome appended, "access_denied: …",
"No 'state' parameter found. Please (re)launch the app." It is now a
`SmartLaunchFailure` (`packages/core/src/lib/smartLaunchFailure.ts`) with five
kinds — refused, not launched, unreachable, the patient's record unread, and a
`failed` fallback — worded in `SmartLaunchErrorNotice`, exported from `SmartLaunch.tsx` in
`packages/app-shell` because both apps mount `/launch` and `/redirect` from
there (and in that file because `check:template` exempts a bare page's `<h2>`
only in a route element outside the shell). The raw error goes to the console
only. Most of what fhirclient throws is a plain `Error`, so the
classifier reads fhirclient's own message text; that is fragile and still safe,
because an unrecognised message falls to `failed` and is worded like the rest.
`apps/clinical/src/pages/smartLaunchError.test.tsx` mounts both pages over the
real `authorize()` and `ready()` — a fresh `BrowserAdapter` per case, because the
library caches the page URL in the one it builds at import — and pins each
message the classifier depends on. `PathwayLoadError` printed `loadPathway`'s
error ("no PlanDefinition with url http://… Run `npm run copy-fhir …`") in a
`<pre>` on the clinician's `/patient/pathway`, under a `check:fhir-render`
exemption that argued it was "an error string, not a resource" — the right
answer to the wrong question. It has one kind, so no code: the clinician gets a
sentence, and the `<pre>` renders under `useInspect()`, which here is a LIVE
branch because the guide's pathway pages render it too.

⚠️ **A CDS card's `detail` is clinician copy for EVERY consumer, and the
problem-list card's said "harmonized concept, LOINC 93374-7, recorded
2026-10-09" in it until 2026-10-09** — built in core
(`packages/core/src/lib/cdsHooks/problemListCard.ts`), followed by every note on
the pathway step, two SNOMED CT ids and an appended value-set canonical among
them. Seen on a live SMART sandbox run and on the mock EHR alike. **Decided:
change `detail` for everyone, not only in the app's rendering** — CDS Hooks
defines it as text the host displays to its user, the host's user is a
clinician, and an in-app rewrite would leave every host showing the wire words.
The same day the published pathway had gained a `clinician-facing` marker on its
notes, and the card follows it rather than a rule of its own: the marked notes
(the usual entries, and the ICD-10-CM billing pair — split from its verification
sentence at the boundary, as any two-reader note is) make `detail`; the unmarked
ones travel verbatim in the extension (`spier-implementer-notes`: the SNOMED CT
ids and their value set), beside `spier-risk-concept` (the LOINC code, the tier
coding, the timestamp). A host's code reads both; the guide's card-JSON viewer
shows them; nothing is lost from the wire. This replaced a by-name exemption for
`.cds-card-rationale` in the clinical page scan, which had recorded the opposite
decision — the card names codes — earlier the same day.
`apps/clinical/src/components/guidanceCardCopy.test.tsx` renders the rail with
the real builder's guidance cards for every demo patient and applies
`check:jargon`'s clinical rules, loaded from `scripts/lib/reader-jargon.mjs`,
to what renders and to the `detail` a host receives.

⚠️ **The 18 fillers and 11 recorders are ONE element definition**
(`packages/tool-views/src/data/toolViews.tsx` — a package since 2026-09-19, so
the rule is a boundary rather than a convention), rendered by two route
families: the clinician's published `/patient/assessments/*` and
`/patient/workflow/*` paths (the catalog's 36 launch paths, every CDS card's
`type: "smart"` link, every SMART `intent`) and the guide's tool pages
(`/guide/tools/TL-0NN`, which resolve a tool's launch-path slug against the
map — `apps/guide/src/data/toolForms.ts`). They must stay one definition — two
copies drift on a `persistName` and the guide then documents a resource the app
does not write. **`npm run check:tool-view-routes`** pins that the map and every
app's route lookups agree, by parsing both as text; `toolViews.test.ts` keeps
only what is local to the map itself; `toolForms.test.ts` pins that every view
is reachable from some tool page, which is the property folding the try route
into the tool pages could have lost.

⚠️ **The tool page owns the header above the form, and the view is told so.**
On the clinician's routes a view IS the page and draws its `PageHeader`; on
`/guide/tools/TL-0NN` the page draws one naming the tool — which matters exactly
where four tools share one recorder — and sets `PageHeaderOwnerContext` to
`page` in the same file. Default `view`, so the clinical app is unchanged by the
context existing. A recorder under `page` keeps its `lede` inside the card. This
is a sixth axis beside inspection, chrome and surface links, for the reason each
of those gives for its own. `ToolPage.test.tsx` counts the rendered headers,
which is the thing `check:template`'s text scan cannot.

⚠️ The tool page is a SIBLING of the `/guide` layout, not a child, and it IS a
`guideSections.ts` entry (`tools/:toolRef`). The try route it replaced was not
one, on the argument that a route rendering recorders that write to patient
context is not a guide page; that argument confused patient CONTEXT with
patient DATA. The guide's store is unseeded, the boundary gate permits context
and forbids fixtures, and the gate already walked every view transitively
through the guide's own `surfaceLinks.ts` — so declaring the page changed what
is checked, not whether it passes.

## Two build surfaces, two route tables — no flag folds either way any more

`VITE_SURFACE=clinical` is a build TARGET, read only by `vite.config.ts` to
pick which `index.html`/entry under `apps/{guide,clinical}` vite starts from;
the old `surface.ts` module and its `IS_DEMO` are deleted.
`apps/clinical/src/App.tsx` registers the two SMART apps with no guide route;
`apps/guide/src/App.tsx` registers the Adoption Guide with **no SMART-app
page**. A demo-only page is simply absent from the clinical table (and vice
versa) — no conditional import, no guard block, because each app is its own
file: "a page this app does not declare is not reachable here, full stop"
(`apps/guide/src/App.tsx`'s own header comment). A redirect that differs by
surface is just two apps each declaring their own `<Route>` (the route-table
reader wants `<Navigate to="…">` verbatim).

⚠️ **NEITHER build carries the demo population** (2026-09-19). It is not a shim
any more: `LocalDataSource` takes its seed corpus as a **constructor argument**
defaulting to empty, and `PatientProvider` takes `populationPatients` the same
way — nothing in either app passes one. The guide's fillers want exactly the
unseeded store, and the clinical app reads its cohort from the server. The old
`@spier/demo-population` → empty-shim alias is **gone**, because a
build-surface flag was doing a dependency's job.

`npm run build:clinical` then `npm run check:surface` reads BOTH bundles: guide
pages in demo only, SMART-app pages in clinical only, and the 14 patients in
neither. ⚠️ That third rule **cannot be checked both ways** — a marker absent
from everything is indistinguishable from one that stopped matching — so the
first two rules are its positive control, and weakening them makes it
unfalsifiable. It is in the CI build job, not in `verify`.

⚠️ The alias reader (`scripts/lib/vite-alias.mjs`) scans `vite.config.ts` for
the literal `find:` — even in a comment — and throws on one it cannot parse;
that is why the config's comments say "alias entry" and not the property name.

## Routing and base path

`HashRouter` (see `apps/guide/src/main.tsx`) — GitHub Pages compatible. The
Vite `base` is env-driven (see `vite.config.ts`): `/` on the Workers, and on Pages whatever the
repo's Pages settings say — `/` on the custom domain, the repository name without
one — which `deploy.yml` reads before it builds. Never hardcode an absolute asset path. Which host serves
what is in [`workers.md`](workers.md).
