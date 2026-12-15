# Docs gates: markdown links, prose paths, and plan status

The only gates that trigger on `docs/**`. The HL7 working-group use-case
workbook that used to be generated and gated here left the repo on 2026-12-15;
git history has it.

Moved out of `CLAUDE.md`, which keeps the commands and the rules and links
here for the reasoning. Every ⚠️ below is a defect that shipped: the paragraph
exists because something passed while checking nothing, or read correct-looking
and was false. See [`docs/internals/README.md`](README.md).

Also at the repo root and dependency-free — every relative markdown link in a
tracked `.md` file must resolve:
```
node scripts/check-md-links.mjs   # every relative link in a tracked .md resolves
```
⚠️ **This is the ONLY gate that triggers on `docs/**` or the root `README.md`.**
`web-lint.yml` covers `apps/`, `packages/`, the root tooling, `services/`, `ig/input/resources/questionnaires/` and `ig/`, so a
docs-only change triggered no workflow at all — which is how the `packages/`
reorganizations left **14 dead links** across the plan docs and two READMEs:
#389 (`web/src/lib/` → `packages/core/src/lib/`), #392 (`web/src/data/fhir/` →
`packages/fhir-artifacts/generated/`), and the Roadmap page's deletion, which took
`roadmap-snapshot.yml` and `fetch-roadmap.mjs` with it. #470 fixed 4 of the 14
by hand while consolidating `docs/`; the other 10 needed this gate to find. One
was `services/mock-ehr/README.md` → the shared FHIR resource rules, the file this
document tells you to read before changing a write validation. It runs in its own
`docs-links.yml`.

It asserts only that a target **resolves** — not that it points at the right
thing, and a `:137` suffix is checked as far as the file, since pinning a line
number would churn on every edit above it. Four skips, each for its own reason:
`http(s):`/`mailto:`/bare `#anchor`; **`.html` from a file under `ig/input/`**,
which the IG Publisher resolves at render time and `check-ig-narrative.mjs`'s
check H owns (anywhere else an `.html` target is a repo file like any other); targets containing
**`…`**, prose
ellipsis in inline code shaped like a link (`StructureDefinition-…`) rather than a
path; and **gitignored** build output like `ig/fsh-generated/`, which is correct
to link to and absent from a clean checkout — asked of `git` rather than
hardcoded, and note git needs a **trailing slash** to match a directory-only
pattern against a path that does not exist.

⚠️ **Fenced code blocks are deliberately IN scope.** A link in a fence never
renders as a link, so skipping them would be defensible — but a stale *path* in a
code block is exactly the drift worth catching, and this is what found
`ig/input/resources/questionnaires/README.md` documenting copy-fhir's destination as
`web/src/data/fhir/*.json` long after #392 moved it. The cost is that prose
*about* link syntax trips the gate; write such an example without the parentheses.

Liveness is the #232/#261 guard: it fails when it finds no markdown files, and
when the count of resolved links drops under `LINK_FLOOR` (~half the real count,
printed on every run). All five failure modes were planted and watched to fail.

⚠️ **It reads every link FORM since 2026-10-06**: inline links — including a
label with nested brackets — reference definitions (outside fences,
where `[key]: value` is code), and `<a href>` / `<img src>`. The first version
read only the inline form with a flat label and skipped every `.html` target, so
all four of those passed planted. `LINK_FLOOR` went 175 → 260 at the same time:
the corpus had grown to 527 resolved links and the floor had slipped to a third.


## The other half: paths written as prose (`check-md-paths.mjs`, 2026-09-19)

```
node scripts/check-md-paths.mjs
```

The links gate resolves **links**. A path written as backticked prose —
``` `packages/core/src/lib/measures.ts` ``` in a running sentence — is not a
link, so it was invisible to every gate in the repo. That is precisely how it
rotted: a scan on 2026-09-19 found **113 missing backticked repo-rooted paths
across 34 tracked `.md` files** (82 outside `docs/plans/archive/`), accumulated
through the `packages/{core,ui,tool-views}` extractions.

⚠️ **Two of them were misses from #547 itself** — the PR that moved the tool
views updated neither `CLAUDE.md:535` nor `docs/internals/tool-views.md`, whose
**opening line** named the file it had just moved. A live internals doc that
`CLAUDE.md` sends readers to began by pointing at nothing.

### Why it is not a bare existence check

⚠️ **Most missing paths are correct prose, and a naive gate would have demanded
they be "fixed".** This repo supersedes rather than deletes, so a doc routinely
names a file precisely because it is gone — "`foundation.css` is the former
`packages/ui/src/index.css`", "they *were* `ig/input/fsh/population-patients.fsh` until
step E2", "(now deleted)". Others point *forward*: the licensing memos name
`ig/input/pagecontent/<tool>.md` pages not yet authored. Of the 82 live
findings, roughly **five** were real defects.

So absence is permitted only through `ALLOWED`, keyed `<md file>::<path>`, each
entry carrying a reason — a reasoned list, never a count, the same rule as
`check-sushi-output.mjs`'s warning allowlist.

The real defects it did find are the shape worth knowing:

- `docs/README.md` carried a link whose **label** named a nonexistent file while
  its **target** pointed at a different, real one. `check-md-links` resolved the
  target and passed; the reader sees only the label.
- `docs/best-practices/licensing-verification-backlog.md` asserted in the
  present tense that a deleted stylesheet "names it first in `--font-display`".

### The allowlist is built to expire

⚠️ An exemption that outlives its reason is worse than none, because it reads as
"checked" forever. Two rules beyond the obvious one:

- an entry whose path **now exists** fails. `apps/guide/src/App.tsx` sat in
  here twice as a forward reference to the `apps/` split, and this rule is what
  made both entries be deleted when that tree landed; the planned patient app is the
  same kind of entry today.
- an entry whose `(file, path)` pair **no longer occurs** fails, so a rewritten
  sentence cannot leave its exemption behind — whether or not the path
  exists (the first version only reported it when the path was also gone).

### What it reads since 2026-10-06

Every backticked token whose first segment is a repo root, with `./`, a
`:line` / `:43–67` / `:145,171` suffix and a `#anchor` stripped **before**
resolving, not used to skip — directories (`docs/instruments/CARS-S/`) and
extensionless files included. The first version read only a token ending in a
file extension, so 650+ paths in live docs were invisible, among them a
licensing memo giving a "Repository location" that did not exist. Gitignored
paths are asked of the VCS, as the links gate does. ⚠️ One structural
exemption: a **directory** under a `RETIRED_ROOTS` tree (`web/`, `web/src`,
`FHIR-Resources/`) is the name of a tree that list already declares gone —
history by construction, ~50 mentions in live docs. Files under a retired root
are still checked, exactly as before; a present-tense claim about a retired
directory is the one thing this cannot see, so the five found on 2026-10-06 were
fixed by hand.

### What it cannot see

- **A path that is wrong rather than absent.** `packages/core/src/lib/foo.ts`
  when the file is really in `packages/tool-views/` passes, because something
  exists at the named path. Existence is checkable; *aboutness* is not.
- **A path not in backticks.** Bare prose paths are unscanned by construction —
  the false-positive rate on unquoted text is far too high.
- **A claim.** This gate checks that a path resolves, not that the sentence
  around it is true. "Docs gate links, not claims" remains the standing hole;
  this narrows it by one property, and `docs/plans/` is still ungated prose.

⚠️ **`docs/plans/archive/` is exempt by directory** (31 of the 113). It is
history by construction, and retargeting a path there would falsify the record
of what was true when the plan was written.

⚠️ **Floors, and why they are not optional.** Every rule above is a rule about
paths the scan *found*, so all of them pass vacuously over a scan that finds
nothing. `FLOOR_PATHS`/`FLOOR_FILES` fail the gate when it reads less than it
should — the same defence `check-md-links` carries, and the same failure
`web-gates.md` records when a module walk fell from 47 to 20 and reported ✓.
Proven by breaking the regex: 0 paths found, floor fired.

⚠️ **`docs-links.yml` deliberately has NO `paths:` filter, since 2026-09-19.**
Both gates resolve a tracked `.md` against **the whole working tree**, so their
input is not the `.md` files — it is those files *and every path they name*. A
commit that only moves `apps/guide/src/Foo.tsx` rots a link and a prose path while
touching no `.md` at all, and under the old `'**.md'` filter the workflow would
not have run. **A workflow that does not trigger reports nothing; it does not
report red** — the same hole one level up. The job has no dependencies and no
build, so running it always costs seconds.


## Notes moved from `CLAUDE.md` (2026-09-20)

### `check-md-paths.mjs` — the half the links gate never saw

⚠️ A bare source path in running text is not a link, so the links gate never
saw it — which is how the `packages/{ui,tool-views}` extractions rotted 45+
paths across 21 files, including the OPENING LINE of this folder's
`tool-views.md`.

⚠️ A bare existence check would be mostly noise, because the convention here
is to SUPERSEDE: "the former `web/src/index.css`" is correct prose about a
file meant to be gone. So absence is allowed only WITH A REASON, and the
allowlist is built to EXPIRE — an entry whose path comes back, or whose
sentence was rewritten, is an error. Since 2026-09-20 the prefixes it
recognises include the RETIRED top-level names (`web`, `FHIR-Resources`), so a
path under a deleted tree is checked rather than skipped — 45 backticked
`web/src/…` paths in live docs had passed ✓ because the deleted root had
fallen out of the derived prefix set.

⚠️ Both gates live in `docs-links.yml`, the ONLY workflow that triggers on
`docs/**` or the root `README.md` — and it now has NO `paths:` filter: both
resolve `.md` against the WHOLE tree, so a commit that only moves a `.tsx` rots
them while touching no `.md`, and a workflow that does not trigger reports
nothing rather than red.

### `check-plan-status.mjs` — finished plans move to the archive

⚠️ Reads a STATUS DECLARATION, never the whole file — a whole-document
scan for these words flags ordinary prose (a dated addendum saying one step
is done), which is how a gate like this gets switched off. A non-archive plan
(any depth) whose primary status claims the work shipped fails; an archived
plan without the `> Archived <date>: …` banner fails.

⚠️ **What a status declaration is, since 2026-10-06** — every form a live plan
used: a `Status:` line (also in a blockquote, a list item or a `## Status:`
heading), the inline `**Date:** … · **Status:** …` header, and a `## Status`
heading over a table, which says "shipped" when no row's lead clause is open
and at least one is done. The done words gained shipped / landed / finished /
completed; a status that also names open work ("not yet", "pending", "except")
is not a shipped claim. The first version read only the bare line and four
words, so `**Status:** all seven PRs have shipped.` passed for two weeks; the
widened gate archived that plan and three whose status tables were all done
(`clinical-app-ux-audit-2026-09-21`, `docs-and-ig-content-consolidation`,
`embedded-panel-smart-launch`, `ig-cleanup-audit-2026-09-16`).
