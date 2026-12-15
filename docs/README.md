# SPiER documentation

The index of every narrative document in this repository. What SPiER is and why lives in the [repository README](../README.md). How to build and change the code lives in [`CLAUDE.md`](../CLAUDE.md) and [`CONTRIBUTING.md`](../CONTRIBUTING.md).

## Where each kind of writing lives

Each kind of prose has one home. Everywhere else links to it or is generated from it, so a claim cannot be true in one file and false in another.

| Kind of prose | Home | Everywhere else |
|---|---|---|
| What an artifact is and when it is used | The FSH `Description` in `ig/input/fsh/`, which renders in the published IG | FSH `//` comments hold repo mechanics only |
| Why an artifact is shaped the way it is | [`decisions/`](decisions/README.md), one record per decision | The IG states the rule. ⚠️ Not `^purpose`: the IG template renders it only on PlanDefinition and ConceptMap pages. |
| How to read, query, or conform to the artifacts | `ig/input/pagecontent/` | The apps link to it and never restate it |
| Build commands, checks, and conventions | [`CLAUDE.md`](../CLAUDE.md) | Never in an IG page |
| Why a check exists and what it cannot see | [`internals/`](internals/README.md), one file per area | `CLAUDE.md` states the rule and links here |
| Mission and approach | [`../README.md`](../README.md) | The IG index keeps two sentences and a link |
| Stage names and tool ids | The pathway-stage CodeSystem and the ActivityDefinitions | Docs quote a stage by its code |
| Plans and status | GitHub issues, plus each plan's own status table | Finished plans move to [`plans/archive/`](plans/archive/) with a banner |
| Licensing evidence | `docs/instruments/<Tool>/licensing/MEMO.md` | The FSH states the status. The memo is the evidence. Both are kept. |

A new doc goes in `reference/` if it transcribes an external source, `plans/` if it proposes work, `research/` if it reports an investigation, `best-practices/` if it is guidance, and `decisions/` if it records why an artifact is shaped as it is. If the fact belongs in the FSH or in `CLAUDE.md`, it gets no doc at all.

⚠️ **Docs are checked for links and paths, not claims.** `docs-links.yml` runs `check-md-links.mjs` and `check-md-paths.mjs` over every tracked `.md`: every relative link must resolve, and every backticked repo path must exist or be allowlisted with a reason. Neither can see a sentence that is simply wrong about what the code does. Verify before you write, and prefer a link to a restatement.

## Strategy and guidance

* [`engagement-strategy.md`](engagement-strategy.md): the three-tier engagement model (health information exchange, mid-range aggregator, direct EHR) plus the standards-body and federal layer that cuts across them.
* [`standards-landscape.md`](standards-landscape.md): the standards SPiER sits inside, including US Core, SDC, Gravity, USCDI+ Behavioral Health, and the federal behavioral health IT initiatives.
* [`best-practices/concept-harmonization.md`](best-practices/concept-harmonization.md): conformance rules for the cross-instrument concept layer, which maps ASQ, C-SSRS, PHQ-9, and the rest into one suicide-risk tier. Pairs with the `concept-harmonization` skill.
* [`best-practices/validation-guide.md`](best-practices/validation-guide.md): how to validate the artifacts, technically and clinically.
* [`best-practices/consent-vs-ds4p.md`](best-practices/consent-vs-ds4p.md): FHIR Consent and data-segmentation standards, explained.
* [`best-practices/strategy-consent.md`](best-practices/strategy-consent.md): an architecture for sharing data across practices.
* [`best-practices/licensing-audit-template.md`](best-practices/licensing-audit-template.md): the per-tool licensing memo template.
* [`best-practices/licensing-verification-backlog.md`](best-practices/licensing-verification-backlog.md): what is still owed on instrument licensing. ⚠️ No status is verified against the rights holder's current terms yet. Tracked under epic [#64](https://github.com/SPiER-Project/adoption-guide/issues/64).

## Decision records

* [`decisions/README.md`](decisions/README.md): one record per decision, covering what was decided, why, what was rejected, and what would reopen it. The IG keeps the rule. These keep the argument.

## Repo internals

`CLAUDE.md` holds the layout, commands, and conventions as rules. [`internals/`](internals/README.md) holds the reasoning: why each check exists, what its load-bearing rule is, and what it cannot see. Every ⚠️ in there is a defect that shipped. Read the file for an area before you change it.

* [`internals/repo-layout.md`](internals/repo-layout.md): why the tree is shaped as it is, and what not to put back.
* [`internals/web-gates.md`](internals/web-gates.md): everything `npm run verify` runs, check by check.
* [`internals/surfaces-and-routing.md`](internals/surfaces-and-routing.md): the two build surfaces, their route tables, and what the clinician-facing app may show.
* [`internals/tool-views.md`](internals/tool-views.md): the instrument forms and recorders, defined once and rendered by both apps.
* [`internals/css-and-page-template.md`](internals/css-and-page-template.md): one page template, two width tokens, one measure, and the checks' limits.
* [`internals/terminology.md`](internals/terminology.md): LOINC and SNOMED codings, when their checks run, and the `PENDING_TX` allowlists.
* [`internals/ig-build.md`](internals/ig-build.md): SUSHI's warning shape, the IG menu and narrative checks, the IG Publisher, and the CQL compile.
* [`internals/fhir-conformance.md`](internals/fhir-conformance.md): the HL7 validator, the FML maps, the scenario checks, and the mapper-reader rule.
* [`internals/measures.md`](internals/measures.md): the four homes of a measure criterion, and exclusion versus exception.
* [`internals/docs-gates.md`](internals/docs-gates.md): the markdown link and path checks and the generated HL7 use-case workbook.
* [`internals/workers.md`](internals/workers.md): the four Cloudflare Workers, none of which the root `verify` covers.
* [`internals/build-gotchas.md`](internals/build-gotchas.md): stale worktrees, the two aliased shims, and the hand-duplicated values.

## Demos and operations

* [`mock-ehr-demo-script.md`](mock-ehr-demo-script.md): the ten-minute walkthrough of the hosted clinical demo, launched inside the mock EHR over a real SMART launch. [`services/mock-ehr/README.md`](../services/mock-ehr/README.md) explains why each page is built the way it is.
* [`smart-sandbox-testing.md`](smart-sandbox-testing.md): exercising the live SMART read and write path against the public SMART App Launcher sandbox.
* [`scheduled-checks-triage.md`](scheduled-checks-triage.md): the weekly terminology workflow, and how to tell real terminology drift from a `tx.fhir.org` outage when it goes red.

## Requirements sources

Faithful transcriptions of external specs. Put editorial judgment in the matching plan, not here.

* [`reference/ssc-stage-tiles-question-set.md`](reference/ssc-stage-tiles-question-set.md): the eight-tile stage and tool structure adopted in July 2026. The stage PlanDefinitions and the tool catalog mirror its tiles.
* [`reference/suicide-care-dashboard-spec.md`](reference/suicide-care-dashboard-spec.md): the *Suicide Care Dashboard* deck: 12 panels, per-tier reassessment intervals, and 17 requested EHR data elements. ⚠️ The deck's `Z91.82` is *personal history of military deployment*, not self-harm history. Do not propagate it.
* [`reference/suicide-safer-care-pathway-spec.md`](reference/suicide-safer-care-pathway-spec.md): the *Suicide Safer Care Pathway* diagram: three care events, the PHQ-9 item 9 rule, four risk tiers, per-tier obligations, and three KPIs. ⚠️ It carries the same `Z91.82` error and states the corrected pair.

## Plans

Each plan carries its own status table, which is the source of truth for what has landed. A finished plan moves to [`plans/archive/`](plans/archive/) with a banner rather than being deleted.

* [`plans/next-session-handoff.md`](plans/next-session-handoff.md): start here. It says which plan to read first and why.
* [`plans/reader-copy-editorial-pass.md`](plans/reader-copy-editorial-pass.md): reader copy against SPiER's editorial standards, across the guide, the clinical apps, and the IG.
* [`plans/suicide-safer-care-pathway.md`](plans/suicide-safer-care-pathway.md): the pathway as a published PlanDefinition, and the guide pages rendered from it.
* [`plans/suicide-care-dashboard.md`](plans/suicide-care-dashboard.md): implementation analysis of the dashboard deck, under epic [#277](https://github.com/SPiER-Project/adoption-guide/issues/277).
* [`plans/stage-5-coordinate-handoffs.md`](plans/stage-5-coordinate-handoffs.md), [`plans/stage-6-track-follow-up.md`](plans/stage-6-track-follow-up.md), [`plans/stage-7-track-risk-over-time.md`](plans/stage-7-track-risk-over-time.md): FHIR design for the stage 5, 6, and 7 tools.
* [`plans/smart-filler-writeback-ladder.md`](plans/smart-filler-writeback-ladder.md): the SMART form-filler writeback ladder, derived from the code.
* [`plans/user-scoped-smart-launch.md`](plans/user-scoped-smart-launch.md): how the caseload became a SMART app launched with no patient in context. ⚠️ Read Phase D before proposing to retire the guide's bundled patient data again.
* [`plans/mock-patient-smart-launch.md`](plans/mock-patient-smart-launch.md): mock patients for a SMART launch.
* [`plans/clinical-app-redesign-briefs.md`](plans/clinical-app-redesign-briefs.md): one session brief per PR for the clinical app redesign.
* [`plans/surfaces-and-distribution.md`](plans/surfaces-and-distribution.md): what counts as an app, what ships to whom, and where each surface runs.
* [`plans/repo-and-package-boundaries.md`](plans/repo-and-package-boundaries.md): one repo with declared packages, and why "separate repos?" was the wrong question.
* [`plans/maintainability-audit-2026-09-15.md`](plans/maintainability-audit-2026-09-15.md): shared primitives, frameworks, and origins.
* [`plans/tool-loading-and-views-audit-2026-09-17.md`](plans/tool-loading-and-views-audit-2026-09-17.md): how Questionnaires and CarePlans load and how the tool views are defined.
* [`plans/tool-bundling-audit-2026-09-19.md`](plans/tool-bundling-audit-2026-09-19.md): three questions about the form renderer's bundle weight, each answered with the command that measured it.
* [`plans/medplum-as-host-research.md`](plans/medplum-as-host-research.md): whether Medplum could serve as the mock EHR.

## Research

* [`research/2026-07-terminology-crosswalk-research.md`](research/2026-07-terminology-crosswalk-research.md): terminology, crosswalk evidence, licensing, and prior art. ⚠️ Read its verification annex first. Several codes in the body were checked against live terminology servers and found to be fabricated, and the annex overrides the body.
* [`research/2026-08-us-behavioral-health-profiles-ig.md`](research/2026-08-us-behavioral-health-profiles-ig.md): a direct inspection of the HL7 US Behavioral Health Profiles IG build, its C-SSRS and PHQ-9 alignment with SPiER, and its defects.

## Pilots and use cases

* [`pilot-plans/hie-asq-portability.md`](pilot-plans/hie-asq-portability.md): a two-phase pilot plan for ASQ portability across EHRs through a state health information exchange. Anchors epic [#60](https://github.com/SPiER-Project/adoption-guide/issues/60).
* [`use-cases/README.md`](use-cases/README.md): the HL7 behavioral health use-case workbook. ⚠️ The `.json` files are the source. The `.md` files and everything in `dist/` are generated. Read that README before editing anything in the folder.
* [`outreach/README.md`](outreach/README.md): standing question lists for the dashboard author and the Zero Suicide Institute.

## Where the artifacts live

* **The Implementation Guide**: `ig/`. FSH in [`ig/input/fsh/`](../ig/input/fsh/) is the canonical definition of every profile, value set, code system, activity definition, and plan definition. [`ig/README.md`](../ig/README.md) explains how to compile it.
* **Pathway stages**: defined once in `ig/input/fsh/spier-codesystem.fsh` and assembled into PlanDefinitions in `ig/input/fsh/pathway-stages.fsh`.
* **Questionnaires**: the JSON is in `ig/input/resources/questionnaires/`. Reference material and licensing memos are in [`instruments/`](instruments/README.md), one folder per tool.
* **The apps**: `apps/guide/` and `apps/clinical/`, built from the repository root on the shared code in `packages/`.
* **The Workers**: `services/guide/` serves the guide and the rendered IG, `services/cds/` serves the CDS Hooks endpoint, `services/clinical/` serves the clinical apps, and `services/mock-ehr/` is the host the demo launches from. Each has its own README and its own `npm run verify`.

## Roadmap and issue tracking

[GitHub Issues](https://github.com/SPiER-Project/adoption-guide/issues) is the only place the roadmap lives. Label conventions are in [`CONTRIBUTING.md`](../CONTRIBUTING.md).

* **No per-tool epics.** They were retired on 2026-10-07 because they never closed and drifted from the code. A tool's status lives in its ActivityDefinition and the catalog.
* **Milestones carry finishable tasks only.** An epic that no merge can close does not go in a milestone.
* **Cross-cutting workstream epics:** [#60](https://github.com/SPiER-Project/adoption-guide/issues/60) HIE pilot, [#61](https://github.com/SPiER-Project/adoption-guide/issues/61) ED Functional Profile, [#62](https://github.com/SPiER-Project/adoption-guide/issues/62) Inpatient Functional Profile, [#64](https://github.com/SPiER-Project/adoption-guide/issues/64) tool licensing audit, [#65](https://github.com/SPiER-Project/adoption-guide/issues/65) federal-regulator briefing, and [#77](https://github.com/SPiER-Project/adoption-guide/issues/77) the concept layer.
* **Bundle labels:** `bundle:ed-profile` groups the issues the ED Functional Profile needs before it can ship.

## Claude Code skills

* `.claude/skills/assessment-to-ig/`: converts a validated assessment into the full SPiER artifact set.
* `.claude/skills/fhir-questionnaire-quality/`: reviews a single Questionnaire for portability.
* `.claude/skills/concept-harmonization/`: the concept layer that spans instruments.
