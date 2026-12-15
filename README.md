# SPiER

SPiER helps make the technology behind suicide care work the way high-quality care is intended to work. This repository holds SPiER's open, vendor-neutral FHIR standard for suicide care and two working demonstrations built from it.

**[Implementation Guide](https://spier-project.github.io/adoption-guide/ig/)** · **[Guide](https://spier-project.github.io/adoption-guide/)** · **[Clinical demo](https://spier-mock-ehr.spier-project.workers.dev)** · **[Issues](https://github.com/SPiER-Project/adoption-guide/issues)**

## Why this work matters

A person at risk of suicide moves through many hands: the emergency department, inpatient and outpatient care, primary care, a crisis line, and community services. Too often the safety plan and the risk assessment stay behind with the system that created them.

Picture a person screened with the Ask Suicide-Screening Questions (ASQ) tool in an emergency department, assessed with the Columbia-Suicide Severity Rating Scale (C-SSRS), and discharged with a safety plan built using the Stanley-Brown Safety Planning Intervention. Two days later they see an outpatient clinician at a different organization. Today that clinician usually starts over. With the information captured in a shared shape, the next care team can see which screener was used, the current risk level, and the coping strategies and supports the person already named, and pick up where the emergency department left off.

The field has already defined what high-quality suicide care includes. SPiER did not create a new clinical model or care pathway. It works on the technology layer, so that systems can support the care people are already delivering.

## The approach: capture, translate, act

The three steps build on each other. A result has to be captured in a structured way before it can be translated, and it has to be translated before a system can act on it.

- **Capture.** Each validated instrument, such as the ASQ, the C-SSRS, and the Stanley-Brown Safety Plan, is published in one canonical FHIR `Questionnaire` shape, so it is recorded the same way in every system that uses it. National standards like US Core and USCDI cover demographics, diagnoses, and medications, but not yet suicide screening, assessment, or safety planning.
- **Translate.** Each screening and assessment instrument maps into one shared suicide-risk tier, carried on LOINC `93374-7` (*Suicide risk level*). A receiving system can act on a result without running the tool that produced it. The approach follows the HL7 Gravity Project's work on social-needs screening and uses HL7 Structured Data Capture extraction. An instrument with less detail maps to the widest tier it can support, and the derived tier is an unconfirmed screen that calls for follow-up, not a diagnosis. The rules are in [`docs/best-practices/concept-harmonization.md`](docs/best-practices/concept-harmonization.md).
- **Act.** The response to a positive screen already exists as written, endorsed practice. The Implementation Guide encodes it as `PlanDefinition` logic and CDS Hooks cards, so the next step appears at the right moment. SPiER surfaces the next step. The care team, or the organization's configured policy, decides.

The work is contributed to the HL7 work groups that shape clinical data standards. The path is draft, test with partners, contribute to HL7, and influence the published standard.

## The Suicide Safer Care Pathway

The Implementation Guide organizes its artifacts around the eight-stage Suicide Safer Care Pathway, so an implementation supports a person's whole course of care rather than a single screen.

| # | Stage | Code |
|---|---|---|
| 1 | Identify Possible Risk | `identify-possible-risk` |
| 2 | Clarify Risk | `clarify-risk` |
| 3 | Define the Risk Picture | `define-risk-picture` |
| 4 | Document Safety Actions | `document-safety-actions` |
| 5 | Coordinate Handoffs | `coordinate-handoffs` |
| 6 | Track Follow-Up | `track-follow-up` |
| 7 | Track Risk Over Time | `track-risk-over-time` |
| 8 | Measure and Share the Data | `measure-and-share` |

The stage codes and their official names are defined once, in `ig/input/fsh/spier-codesystem.fsh`. Quote a stage by its code. Names have changed before, and this table is a copy.

## What is in this repository

SPiER publishes three things from this repository. Both demonstrations read the same compiled artifacts as the Implementation Guide, and a build gate fails if either one disagrees with it. That makes them evidence for the standard rather than a second implementation of it.

| Offering | What it is | Source |
|---|---|---|
| [Implementation Guide](https://spier-project.github.io/adoption-guide/ig/) | The published FHIR R4 standard: profiles, value sets, code systems, activity and plan definitions, measures, and the instrument Questionnaires | [`ig/`](ig/README.md) |
| [Guide](https://spier-project.github.io/adoption-guide/) | A site that explains the pathway and the published artifacts, with a data dictionary and a working form for every instrument. It holds no patient data. | [`apps/guide/`](apps/guide/README.md) |
| [Clinical demo](https://spier-mock-ehr.spier-project.workers.dev) | Two SMART on FHIR apps, a patient record and a caseload view, launched from a mock EHR with synthetic patients | [`apps/clinical/`](apps/clinical/README.md), [`services/mock-ehr/`](services/mock-ehr/README.md) |

The **CDS Hooks service** belongs to the standard rather than to either demonstration. An organization points its own EHR at the service and receives the cards without installing anything from SPiER. See [`services/cds/`](services/cds/README.md).

[`docs/mock-ehr-demo-script.md`](docs/mock-ehr-demo-script.md) is a ten-minute walkthrough of the clinical demo.

## Instruments

The Implementation Guide models 11 instruments today:

- Ask Suicide-Screening Questions (ASQ)
- Patient Health Questionnaire-9 (PHQ-9)
- Patient Safety Screener-3 (PSS-3)
- PSS-Full, an acute-care screen that adds a site-defined risk step to the PSS-3
- Suicide Behaviors Questionnaire-Revised (SBQ-R)
- Columbia-Suicide Severity Rating Scale (C-SSRS), in four versions
- National Institute of Mental Health Brief Suicide Safety Assessment (BSSA)
- Collaborative Assessment and Management of Suicidality (CAMS)
- Suicide Assessment Five-Step Evaluation and Triage (SAFE-T)
- Stanley-Brown Safety Planning Intervention
- Crisis Response Plan (CRP)

[`docs/instruments/README.md`](docs/instruments/README.md) lists each one with its pathway stages. Each instrument's `ActivityDefinition` in the Implementation Guide is the authority for its stage, codes, and licensing status.

## Getting started

You need Node 22.22.2 or later. Java 17 or later is needed only for the HL7 validator and the IG Publisher.

```bash
npm install
```

```bash
npm run dev
```

`npm run dev` compiles the Implementation Guide with SUSHI, copies the generated resources into place, and serves the Guide. `npm run dev:clinical` serves the clinical apps instead.

```bash
npm run verify
```

`npm run verify` runs the typecheck, the linters, every repository check, and the unit tests. CI runs the same command. The four Cloudflare Workers under `services/` each have their own `npm install` and `npm run verify`.

## Repository layout

| Path | What it holds |
|---|---|
| [`ig/`](ig/README.md) | The FHIR Implementation Guide. FSH in `ig/input/fsh/` is the canonical source for every profile, value set, code system, activity definition, and plan definition. Hand-authored Questionnaires are in `ig/input/resources/questionnaires/`. |
| `apps/` | The two front ends: [`guide/`](apps/guide/README.md) and [`clinical/`](apps/clinical/README.md) |
| `packages/` | Shared code: the domain layer ([`core/`](packages/core/README.md)), the design system ([`ui/`](packages/ui/README.md)), the instrument forms and recorders ([`tool-views/`](packages/tool-views/README.md)), the SMART runtime ([`app-shell/`](packages/app-shell/README.md)), the synthetic patients ([`demo-population/`](packages/demo-population/README.md)), and Worker tooling |
| `services/` | Four Cloudflare Workers: [`guide/`](services/guide/README.md), [`clinical/`](services/clinical/README.md), [`cds/`](services/cds/README.md), and [`mock-ehr/`](services/mock-ehr/README.md) |
| [`docs/`](docs/README.md) | Strategy, decision records, instrument reference material, plans, and research |
| `scripts/`, `tests/` | Repository checks and cross-package tests |

The repository root is the single tooling host: one `package.json`, one `node_modules`, and every build and lint config.

## Documentation

- [`docs/README.md`](docs/README.md) indexes every document in the repository.
- [`CLAUDE.md`](CLAUDE.md) lists the build commands, the checks, and the conventions they enforce.
- [`docs/internals/`](docs/internals/README.md) explains why each check exists and what it cannot see.
- [`docs/decisions/`](docs/decisions/README.md) records why artifacts are shaped the way they are.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md). Work is tracked in [GitHub Issues](https://github.com/SPiER-Project/adoption-guide/issues).

## License

What SPiER wrote in this repository is dedicated to the public domain under [CC0 1.0 Universal](LICENSE). That covers the FHIR profiles, value sets, code systems, maps, pathways, and measures, the narrative, and the application and tooling code.

**The dedication does not cover the instruments.** Several Questionnaires in [`ig/input/resources/questionnaires/`](ig/input/resources/questionnaires/), and the reference material in [`docs/instruments/`](docs/instruments/README.md), reproduce screening and assessment instruments whose developers hold the copyright and set the terms of use. Each Questionnaire states its own copyright. [`docs/best-practices/licensing-verification-backlog.md`](docs/best-practices/licensing-verification-backlog.md) records what has and has not been checked against each source. Third-party dependencies keep their own licenses.
