# Reader copy against the editorial standards: plan

**Status:** PRs 1–5 merged (D1, D2 and D4 settled 2026-12-14, D3 on 2026-12-15). D5 is open, and so are the items under *What is left*.

## Why

Stakeholder review of the guide flagged its framing. The site asks a reader to
**adopt SPiER**, as though SPiER were a new intervention, and calls the pathway
**SPiER's protocol**. Neither is true: the guide shows teams how to run
established suicide-safer care practices in the EHR they already have.

The project's editorial and communications standards manual (an internal
document, held outside this repo) settles the same point in general terms.
It says SPiER did not create new clinical protocols or a new care pathway. It
lists "SPiER protocol", "SPiER model" and "SPiER recommendations" as language to
avoid, and it says SPiER is not a product, application or platform. The
manual also sets terminology rules (person-first language, "people delivering
care" when speaking broadly, "health care" as two words) and style rules (serial
comma, avoid em dashes and semicolons).

This plan scopes a pass over **reader copy** on three surfaces: the guide, the
clinical apps, and the published IG's prose. It changes words only. No
identifier, canonical URL, route path, component name or resource shape moves.

## What a scan found

The scan read string literals, templates and JSX text in non-test source (so code
comments are excluded), the prose fields of the FSH (`Title`, `Description`,
`title`, `description`, `purpose`, `documentation…display`), the IG page content
and the Questionnaire JSON. Counts are strings, not words, and some hits are
legitimate (below).

| Term | Guide | Clinical | Core catalog | IG FSH | IG pages | Questionnaires |
|---|---:|---:|---:|---:|---:|---:|
| adopt / adoption | 18 | 1 | 0 | 9 | 9 | 0 |
| protocol | 22 | 8 | 8 | 11 | 16 | 4 |
| "SPiER pathway" | 0 | 0 | 0 | 25 | 1 | 0 |
| "SPiER recommends" | 3 | 0 | 0 | 0 | 0 | 0 |
| clinician(s) | 21 | 4 | 17 | 26 | 17 | 8 |
| provider(s) | 12 | 9 | 6 | 13 | 0 | 0 |
| high-risk patient(s) | 0 | 1 | 1 | 3 | 0 | 0 |
| healthcare (one word) | 1 | 0 | 0 | 0 | 0 | 0 |
| em dash | 17 | 80 | 137 | 186 | 125 | 37 |

The core catalog column is strings in `packages/core/src` that both apps render
(tool metadata, stage blurbs, card text).

**Not every hit is a problem.** "Site protocol", "local protocol", "CALM
protocol" and "the response protocols already exist" name someone else's
protocol, which is accurate. Most "adopt" hits in the IG pages are the
repository's name in a URL. The Zero Suicide mapping page discusses Zero Suicide
specifically, which the manual allows. The problem is narrower: copy that
claims the pathway, the protocol or the recommendation **as SPiER's**, or
frames the reader's choice as adopting SPiER.

## Decisions needed before the pass

| # | Decision | Recommendation |
|---|---|---|
| D1 | What the guide calls itself, in place of "Adoption Guide" (page eyebrow, sidebar name, home page eyebrow) | **Settled: "Guide"** in the interface and "the guide" in prose. "Implementation Guide" would collide with the FHIR IG, which the site also links to. |
| D2 | Whether the published IG's prose changes too: the stage titles ("SPiER Pathway — Clarify Risk Stage") and the purpose sentence on six tools ("Belongs to the … stage of the SPiER pathway") | **Settled: yes, prose only.** "Suicide Safer Care Pathway: Clarify Risk Stage" (the pathway's own name, as the IG already spells it) and "…stage of the suicide-safer care pathway". Titles and purposes are not identifiers; the IG is a 0.1.0 draft. |
| D3 | What to call the people at the chart | **Settled: "care team" or "people delivering care" when the guide speaks broadly; keep "clinician" where it means the one person using the app.** The manual allows "clinicians" selectively. |
| D4 | The "Provider App" page name | **Settled: "Care Team App"**; the `provider-app` path stays so links do not break. |
| D5 | Whether the home page uses the manual's website tagline, which must be used exactly as written | Ask the communications lead. The current headline is not a tagline and can stay. |

## The work, as five PRs

### PR 1: the framing (ships first, needs no decision)

The strings that make the claim the review objected to. Each is one string and
fits its page budget.

| Where | Now | Proposed |
|---|---|---|
| `apps/guide/src/content/overview.ts`, door `adopt` | "If you are deciding whether to adopt" + "the protocol SPiER implements" | "Use the guide to put suicide-safer care into practice" + "the established care pathway, step by step" |
| same file, lede | "Everything SPiER publishes is free to adopt." | "Everything SPiER publishes is free to use." |
| same file, step *Act* | "SPiER recommends; the clinician decides." | "SPiER surfaces the next step. The care team decides." |
| `apps/guide/src/pages/CarePathway.tsx` lede | "If you are deciding whether to adopt SPiER, this is the protocol it implements…" | "Use the guide to put suicide-safer care into practice. This page lays out the established care pathway in plain words, with a way to try it." |
| `apps/guide/src/pages/WhySpier.tsx` | "SPiER recommends; the clinician, or the institution's configured policy, decides." | "SPiER surfaces the next step. The care team, or the institution's configured policy, decides." |
| `apps/guide/src/pages/AdoptionReadiness.tsx` description | "how strongly SPiER recommends it" | "how central it is to the pathway" (the column is `inclusionStatus`: core, optional, future) |
| `apps/clinical/src/pages/PathwayProtocol.tsx` | "The Suicide Safer Care protocol SPiER carries" and "SPiER brings this protocol with it" | "The suicide-safer care pathway, as published" and "SPiER carries this pathway with it" |

The clinical page's subtitle is the nearest string in the code to "SPiER
Protocol" and is probably what the reviewer saw.

Tests that pin these strings: `apps/guide/src/pages/CarePathway.test.tsx` (the
lede's opening words). Update the assertion to the new opening, not to a looser
match.

### PR 2: the guide's name and section names (needs D1, D4)

Settled names: "Guide", "Care Team App", "Tool Readiness" and "EHR Readiness
Rubric". The IG's `conformance.md` links to the readiness page by its old
name; that line is published prose and moves with PR 3.

- "Adoption Guide" as the eyebrow (`overview.ts`, `AdoptionGuide.tsx`) and the
  sidebar's accessible name (`Sidebar.tsx`); "this adoption guide" in
  `WhySpier.tsx`.
- "Adoption Readiness" to "Tool Readiness"; "Adoption Rubric" and "EHR Adoption
  Rubric" to "EHR Readiness Rubric" (`guideSections.ts`, `AdoptionReadiness.tsx`,
  `PatientJourney.tsx`, `EhrAdoptionRubric.tsx`).
- "Provider App" label per D4.
- Paths stay (`/guide/tools/readiness`, `/guide/adoption-rubric`,
  `/guide/provider-app`): a path is not reader copy, and renaming one needs
  redirects for every inbound link.
- Tests that assert the names: `Sidebar.test.tsx` (the nav's accessible name
  and two row labels), `guideSections.test.ts`, `PatientJourney.test.tsx`,
  `PageHeader.test.tsx` (fixture text only), and the clinical
  `LaunchShell.test.tsx` negative for "Adoption Rubric".
- Component and file names (`AdoptionGuide.tsx`, `.adoption-readiness`) stay.
  They are code, and the class names are gated by `check:css-dead`.

### PR 3: the published standard's prose (needs D2)

As built, PR 3 also covers the top-level and two setting pathway titles
("SPiER Suicide Safer Care Pathway"), the stage CodeSystem's title, and
"registry" wherever published prose means the work queue, including the
TL-037 activity's title, which is also the tool's name in both apps.

- The stage PlanDefinition titles in `ig/input/fsh/pathway-stages.fsh`
  (17 `Title:` and `* title` lines).
- The "Belongs to the … stage of the SPiER pathway" sentence in the 6
  ActivityDefinition `purpose` lines that carry it.
- Two code displays and the episode profile's description in
  `ig/input/fsh/risk-episode.fsh` ("tracked along the SPiER pathway"). That
  description also calls the work queue a "registry", a word the manual avoids
  because it suggests a data registry.
- The measure description in `ig/input/fsh/measure-and-share.fsh` and the
  stage CodeSystem's description in `ig/input/fsh/spier-codesystem.fsh`.
- The opening of `ig/input/pagecontent/measurement.md` ("Stage 8 of the SPiER
  pathway").

The clinical app already drops the second sentence of a purpose
(`apps/clinical/src/lib/toolCopy.ts`), so the clinician never sees it either
way. Its test feeds a literal purpose, not the catalog, and needs no change.

Gates beyond `npm run verify`: `npx fsh-sushi .`, `check-sushi-output.mjs`,
`check-ig-narrative.mjs`, `check-canonical-uniqueness.mjs`, and
`validate-fhir.mjs` before merge.

### PR 4: people and style terms (needs D3)

As built: most guide uses of "clinician" mean the person at the chart and
stay; four broad ones changed. Em dashes go from text a reader sees on
screen. They stay in code comments, developer error messages, empty-cell
placeholders, and any string written into a FHIR resource or a CDS card,
which is wire content and, for the Stanley-Brown map, golden-file tested.

Per-string judgment, not find-and-replace:

- **Person-first:** "a high-risk patient" to "a patient at high risk" in
  `FollowUpAppointmentView.tsx`, `tool-ui-metadata.ts`, `follow-up.fsh` and
  `setting-pathways.fsh` (5 strings).
- **"health care"** in `WhySpier.tsx` (1 string).
- **clinician / provider** in guide prose that means everyone on the care team
  (about 30 strings). The clinical app's uses mostly mean the person at the
  chart and stay.
- **Em dashes** in rendered reader copy (guide, clinical, core catalog: about 230
  strings). The manual says to avoid them "whenever possible", not never. Do
  the guide and clinical copy; leave the IG narrative for a separate decision.
  Whether to add a gate is also separate: a new rule needs a planted defect
  that turns it red before it can be trusted.
- **Em dashes in the IG** (decided after the first commit: do them too, in the
  same PR; about 400 strings). Changed: resource titles and descriptions,
  purposes, copyright prose, concept definitions, `^short`, documentation
  displays, ConceptMap comments, the IG pages, and the Questionnaires'
  top-level title, description, purpose and copyright. "Example — X" becomes
  "Example: X", or "Example X: Y" where the title already has a colon. Held,
  because the text is written into records or is the instrument's own wording:
  concept displays and designations, answer displays, Questionnaire item text,
  element values in example instances, quoted rights-holder notices, comments,
  CQL and the `.fml` maps.

PR 4 merged with its first commit only (#729). The IG commit went in with PR 5.

### PR 5: record-bound labels (#730)

Carries the IG commit above, plus the em dashes in labels that are written
into records. Each label changed in every copy at once (CodeSystem, ConceptMap,
Questionnaire answer, mapper, example, demo patient and test), so each still
matches its code list. Codes are unchanged, and results already saved keep
their old wording.

- CAMS: the "resolved" disposition and the five self-rating answers.
- Tool licensing: the "SPiER-authored" and "Unknown" statuses.
- BSSA's emergency disposition and SAFE-T's three risk-level answers.
- C-SSRS risk-level texts and PHQ-9 item 9 interpretations.
- The completed-assessment note's type text, now "Completed assessment:"
  followed by the form title.

Held: Questionnaire item text (the instrument's own wording), the crisis-line
text sent to patients, "DEMO ONLY" notes (the Stanley-Brown one is
golden-file tested against its `.fml`), example narrative values, and
archived docs.

## What is left

- **D5**, the website tagline.
- Semicolons and parenthetical asides the manual asks to avoid, which these
  passes did not target.
- "Registry" wording in the clinical app.
- Tool names on first reference (see *Out of scope*).

## Out of scope

- Identifiers: canonical URLs, resource ids, profile names such as
  `SPiERSuicideRiskConcept`, route paths, component names.
- The repository and hosted site names (`adoption-guide` in the GitHub URL and
  `deploy-origins.json`). Renaming those moves every published link to the IG.
- The mock EHR, which is deliberately not SPiER and speaks as an EHR.
- Tool names on first reference (the manual wants the formal name first, for
  example "Stanley-Brown Safety Planning Intervention"). This needs its own
  audit of the tool pages.

## How each PR is checked

- `npm run verify` at the root. `check:jargon` reads the new strings;
  `apps/guide/src/pages/pageLength.test.tsx` and
  `apps/clinical/src/pages/pageLength.test.tsx` hold every page to its word
  budget. **A page that goes over gets shorter copy, never a higher cap.**
- `npm run verify` in `services/guide` and `services/clinical`, which serve the
  built bundles.
- A read of each changed page in the browser, because the scan counts strings
  and cannot judge whether a sentence still reads well.
