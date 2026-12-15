# Build and repo gotchas

The stale-worktree diagnosis that looks like a reverted repo, the two aliased
shims, and the values still duplicated by hand across trees.

Moved out of `CLAUDE.md`, which keeps the commands and the rules and links
here for the reasoning. Every ⚠️ below is a defect that shipped: the paragraph
exists because something passed while checking nothing, or read correct-looking
and was false. See [`docs/internals/README.md`](README.md).


- **Fresh worktrees need `npm install` at the repo root** before any npm script runs.
- ⚠️ **A huge `git status` in the ROOT checkout usually means the ref moved, not
  the files.** Sessions here run `git branch -f main origin/main` from linked
  worktrees to resync after a squash-merge. That updates the shared
  `refs/heads/main` **without touching the root worktree's files or index** — so
  the root can sit on a weeks-old tree while `HEAD` reports today's commit, and
  `git status` reports the whole gap as *staged* changes nobody staged. Observed
  2026-08-13: the root's files were last updated 2026-07-29 (`eaec385`) while
  `main` had advanced to `9d3ef83`, giving **328 "staged" files, 117 of them
  deletions** — which reads exactly like someone reverted the repo.

  **Diagnose from the reflogs before touching anything**, because the wrong
  reading here is destructive and the right fix is one command:

  ```
  git log --oneline -1                      # what HEAD claims
  git reflog show main --date=iso -5        # `branch: Reset to origin/main` = git branch -f
  tail -3 .git/logs/HEAD                    # only records HEAD-mediated changes
  ```

  The tell is a **discontinuity in `.git/logs/HEAD`**: consecutive lines where one
  entry's new value is not the next entry's old value. A checkout cannot produce
  that, so the ref moved without one and the working tree is simply stale. Confirm
  by hashing the tree — `git write-tree`, then look for a commit with that tree
  (`git log --all --format='%H %T' | grep <tree>`). A clean match to an *older
  commit* means no local work exists and `git reset --hard origin/main` is safe
  and lossless. It is **not** evidence that someone ran `git checkout <old> -- .`;
  `CLAUDE.md` said that for a day, and it was wrong.

  Do this diagnosis FIRST. `git reset --hard` destroys the mtimes that date the
  divergence, and `git worktree remove` deletes that worktree's
  `.git/worktrees/<name>/logs/HEAD` — the two records that identify which session
  moved the ref. Both were lost that way before the cause was found.
- **Two of `@formbox/renderer`'s dependencies are aliased to shims** in
  `vite.config.ts` (`shims/`, and therefore in vitest too), because the
  chunk every assessment route loads carried 47% of its gzip in code this app
  cannot execute: **391 → 208 KB gzip**. Each has a gate, each gate treats "not
  aliased" as "nothing to guard" and passes — so the shared alias reader
  (`scripts/lib/vite-alias.mjs`) **throws** on an alias form it cannot parse
  rather than reporting an absence. Do not soften that: a quiet parse failure
  turns both gates green over unguarded shims.
  ⚠️ **The aliases are anchored regexes in the array form, not the object form.**
  Object aliases match by *prefix*, so a `fhirpath` entry also swallows
  `fhirpath/fhir-context/r4` and resolves it to `<shim>.ts/fhir-context/r4`.
  That mistake cost a debugging round; `$` is the fix.
  - **`fhirpath/fhir-context/r5/index.js`** → an empty object (575KB raw / 67KB gzip). The
    renderer statically imports both models and picks by its `fhirVersion` prop,
    which is the literal `"r4"` at both call sites. `npm run check:fhir-r5`
    fails on any other `fhirVersion` (including a computed one it cannot read)
    **and** if the renderer stops importing that exact specifier — the silent
    failure being an upgrade that renames it, putting the 67KB back with the app
    behaving completely normally. That rule first shipped as a substring
    `includes()` and passed a planted rename to `…/r5-renamed`; it matches the
    whole quoted specifier now. It caught the real thing at renderer 0.4, which
    added `/index.js` to the import: the gate went red and the assessment chunk
    had grown by the 67KB.
  - **`@lhncbc/ucum-lhc`** → a throwing shim (557KB raw / 117KB gzip). The full
    UCUM units library, for a conversion nothing here performs: all 18
    Questionnaires are choice/group/string/text/integer/display, and their only
    two FHIRPath expressions are unit-free integer sums.
  ⚠️ **It is `fhirpath` that needs UCUM, not the renderer** — `fhirpath` requires
  it *eagerly at module scope* (`UcumLhcUtils.getInstance()` in three of its
  files) and only uses it for Quantity arithmetic; `@formbox/renderer` builds it
  lazily on Quantity paths alone. So a stack trace mentioning UCUM is not a
  formbox bug, and there is no supported opt-out to reach for: fhirpath declares
  it as a plain dependency with no optional flag and no lighter entry point.
  The shim's methods **throw** rather than returning `{status: 'failed'}`, which
  fhirpath would quietly fold into a result — a silently wrong instrument score
  is the one outcome this app must not produce. `npm run check:ucum` is what makes
  reaching one a build error: it fails if a Questionnaire grows a quantity item, a
  `valueQuantity`/`answerQuantity`, or a unit-bearing expression, **and** it
  derives the required method list from the installed `fhirpath` and
  `@formbox/renderer` rather than hardcoding it, so an upgrade that calls a new
  UCUM method fails the gate instead of a form. Same trade as the `expo-random`
  override documented in `package.json` — prune what cannot execute, and say
  why in the place someone will look.
- **`copy-fhir` is incremental on a content fingerprint, not on mtimes.** It writes `.copy-fhir-manifest` into `packages/fhir-artifacts/generated/` recording the SUSHI version, a hash of every input's content, and a hash of the tree it produced; it skips the ~30s compile only when all three still match. `predev`, `prebuild` and `pretest` run it plain; `verify` passes `--force`, which still means recompile unconditionally. If FHIR data looks stale, run `npm run copy-fhir -- --force`.

  ⚠️ **Two holes closed 2026-10-06, both planted first.** The input set was the FSH, `sushi-config.yaml`, the script and `ig/input/resources/questionnaires/` — but SUSHI also loads every JSON resource under its predefined-resource folders and every `path-resource` folder (its log names `ig/input/resources/maps`), and FSH can bind to them; a ValueSet planted in `maps/`, bound by a profile and then edited, left copy-fhir reporting "up to date" over the old binding. All of SUSHI's predefined folders (`ig/input/resources/**` and siblings) are now inputs. And `--no-compile` wrote a manifest recording the CURRENT inputs over whatever `ig/fsh-generated` held, so after an FSH edit a stale `fsh-generated` copied with `--no-compile` was then vouched for by every plain run; it now writes no manifest, so the next plain run compiles. **Closed 2026-10-07:** SUSHI auto-loads `hl7.fhir.uv.tools.r4`, `hl7.terminology.r4` and `hl7.fhir.uv.extensions.r4` at `#latest` when `sushi-config.yaml` does not name them, so a registry release could change the output without changing the fingerprint. All three are now pinned there, which puts them in the key (a pin edit moves `--print-input-fingerprint`). The price: a pinned package is a published `ImplementationGuide.dependsOn`, which an auto-loaded one was not. Bump a pin in its own PR and diff `ig/fsh-generated` across it.

  **CI shares one compile through that same fingerprint.** `node scripts/copy-fhir.mjs --print-input-fingerprint` prints the inputs hash, and web-lint.yml uses it as the cache key for `packages/fhir-artifacts/generated/`. The key therefore has one definition — spelling the input set out as `hashFiles('ig/input/fsh/**', 'ig/input/resources/questionnaires/**', …)` in YAML would restate, in several jobs at once, the list the script already owns, with nothing comparing the copies.

  ⚠️ **Two properties keep that cache honest, and both are deliberate.** The `verify` job keeps `--force`, so exactly one job per run still derives the tree from source and runs every gate against fresh bytes — if every job restored, an input the key cannot see would let one stale tree satisfy the whole repo and nothing would notice. And the restoring jobs do not *trust* the entry: `copy-fhir` re-reads the manifest inside it and recomputes both fingerprints, so a truncated or tampered entry recompiles. A bad cache degrades those jobs to slow, never to wrong — which is why, unlike deploy.yml's render cache, this one needs no separate completeness gate. The cache is also saved by an explicit `cache/save` placed *after* the gates, never by the combined `actions/cache` action, whose post-step would save a tree whose gates had failed.

  `fml-validate.yml` is deliberately NOT on this cache: it needs `ig/fsh-generated/`, which carries no manifest and so could only be trusted rather than verified. ~20s is not worth a trusted-cache path.

  ⚠️ **It used to compare mtimes, and that is why `prebuild` passed `--force`.** mtimes track edits only where the tree came from editing it — in a fresh CI checkout git stamps every file with checkout time, so they carry no information at all. The cost was a second, identical ~20s compile in the `verify` job moments after the first (measured 2026-09-09: 13:12:07→13:12:48, then 13:13:25→13:13:45). The cheaper half of the fix is incidental; the load-bearing half is that mtimes were also **weaker**, because a hand-edited output looks *newer* and therefore looked fine. The manifest hashes the outputs too, so tampering and truncation rebuild. All six branches — unchanged-but-touched input, changed input, edited output, deleted generated TS, wrong SUSHI version, `--force` — were planted and observed before this landed.
- **Generated files must exist before `tsc -b`.** `packages/fhir-artifacts/generated/*.json` and `packages/fhir-artifacts/generated/care-plan-profiles.generated.ts` (the whole `generated/` directory is gitignored) are produced by `copy-fhir`. On a clean checkout, run `npm run copy-fhir` first or the typecheck/build fails on missing imports.
- **One canonical URL, one definition.** There are still **two authoring
  sources** inside `ig/`, and the rule is about them: `ig/input/fsh/` (compiled
  by SUSHI) is canonical for CodeSystems, ValueSets, profiles and definitions;
  `ig/input/resources/questionnaires/` holds the 18 hand-authored
  Questionnaires, 2 CarePlan templates and one ValueSet (`ASQ/yes-no.json`),
  which SUSHI never reads. ⚠️ **No CodeSystems live in the JSON tree** — this
  paragraph said "and the few local CodeSystems with no FSH counterpart" until
  2026-09-18, describing a category of exception that no longer exists and
  inviting the very thing the next sentence forbids. A new CodeSystem goes in
  FSH; there is no local-exception path. Never define the same canonical URL in
  both sources — three ASQ CodeSystems did, and the hand-authored copies
  silently shadowed the FSH ones with drifted `display` values. The gate is
  `node scripts/check-canonical-uniqueness.mjs` (needs SUSHI output; in
  `ig.yml`). ⚠️ SUSHI catches only *half* of this — it keys duplicates on
  resourceType + id and never reads the JSON tree at all, so a collision on the
  same URL with a *different* id was caught by nothing before that gate.
  ⚠️ Both sources living under `ig/` since 2026-09-19 does **not** merge them:
  SUSHI compiles one and the publisher loads the other, and the gate still
  compares two trees.
- **Drift-prone hand-duplicated values.** Stage IDs, LOINC codes, and ASQ disposition codes are duplicated by hand across `ig/input/fsh/` (canonical, e.g. `pathway-stages.fsh`), `packages/core/src/lib/observationMappers/` (e.g. `phq9.ts`, `asq.ts`), and `packages/demo-population/src/` (e.g. `next-steps.json`, the scenarios). LOINC **per-item** codes are no longer hand-copied into `packages/core/src/lib/observationMappers/fallbackDispatch.ts`: `INSTRUMENT_SIGNATURES` (used to recognize foreign QRs) names only linkIds, and their codes are resolved from `packages/fhir-artifacts/generated/instrument-signatures.generated.ts`, which `copy-fhir` derives from the Questionnaire JSON — so a linkId that stops carrying a code is a type error rather than drift. The same since 2026-10-07 for the result and disposition codes the app emits: `copy-fhir` writes `disposition-codes.generated.ts` (system, code tuple, union, guard) for the ASQ result, PSS-3 result, BSSA disposition, CAMS disposition and outreach-outcome CodeSystems, and the mappers and `followUp.ts` are typed against it — a misspelt or renamed code is a compile error. The hand-authored scenario fixtures and catalog examples are not typed by it. When you change any such code, **grep the whole repo** for the old value and update every site.
- **The Stanley-Brown CarePlan transformation exists twice on purpose.**
  `ig/input/resources/maps/StanleyBrownQRToCarePlan.fml` declares it (and is
  what `PlanDefinition.action.transform` points at);
  `packages/core/src/lib/carePlanMappers/stanleyBrown.ts` executes it in the demo. Both
  are compared against one golden file,
  `scripts/fixtures/stanley-brown/careplan-expected.json` — the FML side by
  `scripts/check-fml.mjs` (Java + network, in `fml-validate.yml`), the
  TypeScript side by `stanleyBrown.parity.test.ts` (offline, in `verify`).
  Change the transformation and you must change both. The normalizer that
  decides which fields are compared is itself duplicated
  (`scripts/lib/careplan-parity.mjs` and the test) because `tsconfig.app.json`
  includes only `src/`; the `.mjs` carries the rationale for every excluded
  field and the two must be edited together.
- **Tool licensing lives in the FSH, and only there.** Every ActivityDefinition
  carries `copyright` plus an `instrument-licensing-status` extension
  (`ig/input/fsh/instrument-licensing.fsh`, issue #127); `Tool.licensing` in
  `packages/core/src/data/catalog/tools.ts` is *derived* from that extension. It used to
  be hand-typed in `tool-ui-metadata.ts`, where the adoption guide could — and
  did — state a licensing position no FHIR artifact backed. Do not reintroduce
  a `licensing` field there. `npm run check:catalog` fails if any AD is missing
  either half, if the code is not in the CodeSystem, or if a multi-AD tool's ADs
  disagree. R4 has no `copyrightLabel`; the extension is the stand-in.
  **A new tool with unsettled terms gets `#unknown`, not a permissive guess** —
  the notice must name where its claim comes from (a filed
  `ig/input/resources/questionnaires/<tool>/licensing/MEMO.md`, or the Questionnaire's own recorded
  notice, or nothing). **No status has been verified against the rights holder's
  *current* published terms** — `docs/best-practices/licensing-verification-backlog.md`
  is the standing list of what is owed, and of why a recorded notice is not a
  verification.
- **Tool ids live in the FSH too, as `ActivityDefinition.identifier`.** A
  `TL-0NN` names one catalogued entry on a stage tile, and every catalogued AD
  carries it in `http://thespierproject.org/fhir/identifier/tool-id` — a system
  the IG publishes as a `NamingSystem`, with the reasoning in
  `ig/input/fsh/tool-id-identifier.fsh`. `tools.ts` **derives** the pairing;
  the hand-written `AD_TO_TOOL_ID` map it used to carry is deleted, with no
  fallback, and `check:catalog` fails if it comes back. That map could only
  ever check itself: the IG published no ids, so the app's pairing was
  unverifiable and an IG page naming `TL-017` named nothing a reader could
  resolve — which is why those ids were stripped out of the rendered pages.
  ⚠️ **`TL-0NN` is not an AD id, and the mapping is many-to-one on purpose.**
  The CAMS SSF-5 is one tool (TL-020) across four session-form ADs, all
  carrying the same identifier. Prose in the IG should still link the AD page
  under the tool's *name* rather than quoting a bare id — the id is for
  machines, and a named link is what a reader can act on.


## The IG Publisher version

⚠️ **Pinned since 2026-10-06** — `IG_PUBLISHER_VERSION` in **`scripts/lib/ig-publisher-release.mjs`**, which both `ig-publish.yml` and `deploy.yml` read (one definition, the treatment `sushi-version.mjs` and `validator-jar.mjs` get). It used to resolve the *latest* release on every run. IG Publisher 2.3.5 shipped at 19:18 UTC that day ("internal processing is moving to be based on R6") and every IG build from then on failed — CQL translated, but ELM generation failed with "Unknown FHIRType" — while the commit that had passed on 2.3.4 that morning failed identically on re-run. A dependency that can turn every PR red on its own release is pinned; `node scripts/lib/ig-publisher-release.mjs --latest` prints HL7's current release, and a bump is its own PR.

The notes below describe the resolver, which now serves only `--latest`.

⚠️ **It is one definition because two copies had already drifted.** `deploy.yml` carried an inline `bash -e` retry loop; `ig-publish.yml` carried a single unguarded `curl | jq` with no retry at all. The loop's two `|| true` guards were load-bearing in a way that is invisible without knowing both failure modes: a curl timeout yields empty output and `jq` exits 0, so the retry works — but an HTML error body (a GitHub API 502, the likelier flake) makes `jq` exit 5, which under `bash -e` aborts the step on attempt 1 so the loop never runs a second time.

⚠️ **An unresolvable tag must fail, never resolve to empty** — an empty tag keys the jar cache on the bare prefix `ig-publisher-` and reuses whatever jar that matches. Both call sites therefore assign and check rather than writing `echo "tag=$(node …)"`, in which spelling `echo` exits 0, `bash -e` never fires, and the step succeeds having written nothing. That is not hypothetical: the script's first draft compared `import.meta.url` against `process.argv[1]` as strings, which never matches in a checkout path containing a space — as this repo's own does (`public health`) — and printed nothing while exiting 0.

Every failure mode (HTML body, HTTP 502, missing `tag_name`, blank `tag_name`, network error, and recovery on the third attempt) is asserted against a stubbed `fetch` rather than assumed.

## The Node floor

**Node 22**, declared once in [`.github/.nvmrc`](../../.github/.nvmrc) and read by
every workflow through `setup-node`'s `node-version-file`. To change it, edit that
one file.

⚠️ **It must not move to the repo root** — Cloudflare Workers Builds reads a root
`.nvmrc` (and `.node-version`) to pick the Node version for the *deploy* build.
See [`.github/NODE-VERSION.md`](../../.github/NODE-VERSION.md).

⚠️ **Dormant since 2026-09-18, not retired.** Workers Builds was disconnected
when the Cloudflare deploy moved into `deploy.yml`'s `cloudflare` job, which gets
its Node version from `.github/.nvmrc` like every other job. The rule above costs
nothing to keep and is the one that bites if anyone reconnects the dashboard
integration — which `services/guide/README.md` says not to do.

### Why the floor is load-bearing, and why 20 → 22 lowers risk rather than raising it

The floor was Node 20, and it was a genuine compatibility contract: several
repo-root gates carried headers saying so, because **two gates shipped that threw
in CI and passed on a developer machine**.

| incident | API | symptom |
|---|---|---|
| `scripts/shift-scenario-dates.mjs` | `fs.globSync` (Node 22+) | `SyntaxError: does not provide an export named 'globSync'` the first time CI ran it |
| `scripts/validate-fhir.mjs` | `Iterator.prototype.map` (Node 22+) | `walkJson(...).map is not a function` |

Both share one shape, and it is not "someone used a new API". It is that
**developer machines ran Node 22 while CI ran Node 20**, so the only environment
that could catch the mistake was the one that ran last. The old mitigation was a
rule nobody could enforce — *a plain-node gate is not verified until it has run on
Node 20* — which is exactly the kind of instruction that works right up until
someone is in a hurry.

Raising the floor to 22 removes the asymmetry instead of policing it: CI and
developer machines now run the same major, so a Node 22 API that works locally
works in CI. That is the actual argument for the bump. Node 20 being
end-of-life (April 2026) is the lesser reason.

⚠️ **The asymmetry can come back, in the other direction.** If your machine moves
to Node 24 or 26 while this file says 22, you are in the same position with the
signs reversed. `nvm use` in the repo root reads a root `.nvmrc`, and this one is
not there — so match it explicitly when a plain-node gate misbehaves only in CI:
`~/.nvm/versions/node/v22.*/bin/node <script>`, which keeps the current `PATH` so
`java` stays available (`nvm use` in a login shell did not).

The two workarounds above were **kept**, not modernised. Both are correct, both are
covered by gates, and rewriting a tested line to use the API that once broke it
buys nothing. `scripts/lib/crc32.mjs` likewise keeps its twelve hand-rolled lines
over `zlib.crc32`: the version argument expired, but the real reason did not —
`build-use-case-workbook.mjs --check` byte-diffs the `.xlsx`, so the checksum has
to be ours rather than whatever the runtime ships.


## Notes moved from `CLAUDE.md`'s gotchas (2026-09-20)

⚠️ **The SUSHI compile in `copy-fhir` is retried 3× (10s, then 30s), and that
is about the CLOUDFLARE deploy, not about flaky FSH.** SUSHI downloads seven
FHIR packages from `packages.fhir.org` on a cold cache; a few minutes of
trouble there failed the Workers build of the public demo on 2026-09-15, on a
commit that touched no FHIR at all. The exposure is asymmetric — Actions caches
the generated tree on the content fingerprint and usually skips SUSHI entirely,
while Cloudflare has no equivalent and compiles from scratch on every deploy.
It retries EVERY failure rather than matching a network error string, because a
signature list is a guard that can silently stop guarding; a real FSH error
just fails again, fast, since the first attempt warmed the package cache.
`COPY_FHIR_SUSHI_ATTEMPTS=1` turns it off while debugging a real error. See
`scripts/lib/retry.mjs`. ⚠️ `scripts/check-sushi-output.mjs` invokes SUSHI too
and is **not** retried — it is a CI gate you can re-run, not a deploy.

⚠️ **SMART registrations live in
`packages/app-shell/src/config/smart-registrations.json`, and only there.** A
SMART app does not have *a* `client_id` — it is registered separately with
every EHR it launches from, so the file maps an issuer's ORIGIN to the id that
EHR issued. **Deliberately a checked-in file and NOT an env var**: a build-time
variable lets the deployed app and the EHR's actual registration disagree, and
the disagreement is invisible until a launch fails at someone else's
authorization server. `scripts/medplum-register-launch.mjs` READS this file
rather than restating a UUID, which is what closes the loop;
`smartClients.test.ts` asserts it still does, that every key is a bare origin
(a FHIR base path silently never matches), and that no issuer is registered
under the fallback id. ⚠️ A `client_id` is not a secret — it travels in the
`/authorize` query string in the clear and this is a public client with PKCE.
The reason an adopter replaces the file is that the registrations are not
*theirs*, not that they are sensitive.
