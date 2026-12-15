# Contributing to SPiER

This repository is the canonical source for SPiER's FHIR artifacts and the two demonstrations built from them. A change to one often reaches the others, so the checks below matter more than they would in a single app.

## Before you change anything

1. Read [`CLAUDE.md`](CLAUDE.md). It lists the layout, the commands, and every convention as a short rule. It is written for coding agents and people alike.
2. Read the file in [`docs/internals/`](docs/internals/README.md) for the area you are changing. Each one explains why its rules exist and what its checks cannot see. Several checks were written after a defect shipped.
3. Use synthetic data only. Never commit real patient data or anything that could identify a person.

## Set up and verify

You need Node 22.22.2 or later. Java 17 or later is needed only for the HL7 validator and the IG Publisher.

```bash
npm install
```

```bash
npm run verify
```

`npm run verify` compiles the Implementation Guide, then runs the typecheck, both linters, every repository check, and the unit tests. CI runs the same command. If you add a check, add it to `verify` and to the list in `CLAUDE.md`.

The four Workers are not covered by the root `verify`, and CI checks all four. If your change touches the catalog, the scenarios, or anything under `packages/`, run each one:

```bash
cd services/guide && npm install && npm run verify
```

Repeat for `services/cds`, `services/clinical`, and `services/mock-ehr`.

Changes to the Implementation Guide, its validation, or the docs have their own standalone checks. `CLAUDE.md` lists them under *the standalone `node` scripts*.

## Where to make a change

| To change | Edit | Never edit |
|---|---|---|
| A profile, value set, code system, or plan definition | FSH in `ig/input/fsh/` | `ig/fsh-generated/`, `packages/fhir-artifacts/generated/` |
| An instrument's form | The Questionnaire JSON in `ig/input/resources/questionnaires/` | |
| The HL7 use-case workbook | `docs/use-cases/ed-scenario-11.json` | `docs/use-cases/dist/`, `docs/use-cases/ed-scenario-11.md` |
| The tab icons | The brand tokens in `packages/ui/src/foundation.css`, then `npm run build:favicons` | `public/favicon.*` |

A check that stays green is not proof that it covers your change. Before you rely on one, plant a defect and watch it fail. [`docs/internals/README.md`](docs/internals/README.md) explains why.

## Writing for readers

Copy that a reader of the Guide, the clinical apps, or the Implementation Guide sees follows SPiER's editorial standards: serial comma, no em dashes, person-first language, and "health care" as two words. It describes SPiER as translating established suicide care into technology capabilities, never as a product or a new clinical model. Reader copy names no script, file, package, or issue number, and `npm run check:jargon` enforces that.

## Issues and labels

[GitHub Issues](https://github.com/SPiER-Project/adoption-guide/issues) is the only place the roadmap lives.

- Work on an instrument is a `type:task` issue with that tool's `tool:TL-XXX` label. Filter on the label to see one tool's work. There are no per-tool epics.
- Epics are for cross-cutting workstreams only, and they stay out of milestones. A milestone holds tasks a merge can finish.
- Other labels: `priority:p1|p2|p3`, `stage:<slug>`, `area:<slug>`, and `bundle:ed-profile`.
- A tool's build status comes from its `ActivityDefinition` and the catalog, not from a label.

## Skills for coding agents

Three Claude Code skills in `.claude/skills/` cover the common instrument work:

- `assessment-to-ig` adds a new instrument: Questionnaire JSON, FSH, an Implementation Guide page, and catalog wiring.
- `fhir-questionnaire-quality` reviews a single Questionnaire for interoperability.
- `concept-harmonization` covers work that spans instruments, such as the shared risk tier and the maps into it.

## License

SPiER's own work in this repository is dedicated to the public domain under [CC0 1.0 Universal](LICENSE). The instruments are not covered by that dedication. The README's *License* section explains the difference.
