#!/usr/bin/env node
/**
 * The clinical surface is clean — asserted from the BUILD OUTPUT.
 *
 * `npm run build` builds the guide (`apps/guide` → `dist/`) and
 * `npm run build:clinical` the two SMART apps (`apps/clinical` →
 * `dist-clinical/`); neither may compile in a synthetic patient, and each must
 * hold only its own pages (docs/plans/surfaces-and-distribution.md §3). That is
 * a property of the emitted bundle, not of the source: an import the source
 * gates cannot follow, or an alias that resolves somewhere unexpected, ships
 * fixtures into a client's EHR with every source gate green. So this reads
 * both output directories and compares them. ("demo" below is the guide build,
 * the name it had when `IS_DEMO` folded one tree two ways.)
 *
 * Every marker is DERIVED from the source that defines it — the demo-only
 * page names from the guide sections' route elements (NOT from the guards
 * themselves; see below), the two
 * demo-only route roots (`/guide`, `/overview`), the patients' display names
 * from packages/demo-population — never typed here. Names, not ids: the app
 * itself spells `patient-001` in a localStorage migration and `patient-011`
 * as the demo default, so an id proves nothing about scenario data, while
 * "Jane Doe" appears nowhere but the fixtures. And the guide's section
 * segments (`pathway`, `tools`) are route segments under /patient too, so
 * the root literals are the markers, and the page chunks cover the sections. And every marker is checked
 * BOTH ways: absent from the clinical bundle AND present in the demo bundle.
 * The second half is what makes the first mean anything: a marker the demo
 * build does not contain either is a marker that has stopped matching, and
 * this gate says so instead of reporting a clean clinical build over it
 * (§3 "Phase C is the part that will be got wrong").
 *
 * ⚠️ Both builds must exist. This gate never builds them itself (a build is
 * the slowest thing in CI and belongs to the build job), and it FAILS — does
 * not skip — when either directory is missing. `npm run build` and
 * `npm run build:clinical` produce them.
 *
 * Proven red on 2026-09-15 by pointing the clinical alias back at the real
 * package (14 patient ids appeared) and by removing one `IS_DEMO ?` guard
 * (the page's chunk appeared) — see the commit that added this gate.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, join, relative } from 'node:path'
import { appRoot } from './lib/app-roots.mjs'
import { relRepo as rel } from './lib/repo.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '..')
const DEMO_DIST = join(repoRoot, 'dist')
const CLINICAL_DIST = join(repoRoot, 'dist-clinical')

let failures = 0
const fail = (msg) => { console.error(`✗ ${msg}`); failures++ }

for (const [name, dir] of [['demo', DEMO_DIST], ['clinical', CLINICAL_DIST]]) {
  if (!existsSync(dir)) {
    console.error(`✗ no ${name} build at ${rel(dir)} — run \`npm run build\` and \`npm run build:clinical\` first. This gate reads the output; it does not produce it, and it does not pass without it.`)
    process.exit(1)
  }
}

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e === 'dist' || e === 'dist-clinical') continue
    const p = join(dir, e)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

// ⚠️ A STALE build is this gate's most exposed false green: it once reported a
// clean surface over output from a build that had just FAILED, because it
// asserted only that the directories exist (docs/internals/web-gates.md). Each
// build's `index.html` — rewritten by every build, `emptyOutDir` — must be newer
// than every source that build reads: its own app, the shared packages, the
// vite config. The same comparison check:outputs makes for its emitted tree.
for (const [name, dir, app] of [['guide', DEMO_DIST, 'apps/guide'], ['clinical', CLINICAL_DIST, 'apps/clinical']]) {
  const builtAt = statSync(join(dir, 'index.html')).mtimeMs
  const inputs = [
    ...walk(join(repoRoot, app)),
    ...readdirSync(join(repoRoot, 'packages')).flatMap((p) => {
      const src = join(repoRoot, 'packages', p, 'src')
      return existsSync(src) ? walk(src) : []
    }),
    join(repoRoot, 'vite.config.ts'),
  ]
  const newest = inputs.reduce((a, p) => { const m = statSync(p).mtimeMs; return m > a.m ? { m, p } : a }, { m: 0, p: '' })
  if (newest.m > builtAt) {
    console.error(
      `✗ the ${name} build at ${rel(dir)} is OLDER than ${rel(newest.p)} — it describes source that has since ` +
        `changed. Rebuild (\`npm run build\` / \`npm run build:clinical\`); a gate reading a stale bundle reports on a build nobody has.`,
    )
    process.exit(1)
  }
}

const walkAll = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e)
    if (statSync(p).isDirectory()) walkAll(p, out)
    else out.push(p)
  }
  return out
}
const bundle = (dir) => {
  const files = walkAll(dir).filter((f) => /\.(js|html)$/.test(f))
  return { files, text: files.map((f) => readFileSync(f, 'utf8')).join('\n'), names: files.map((f) => relative(dir, f)) }
}
const demo = bundle(DEMO_DIST)
const clinical = bundle(CLINICAL_DIST)

// ⚠️ **A marker is a string literal in ANY quote style, never `"…"` alone.**
// Until 2026-12-01 every search below was `text.includes(`"${marker}"`)`,
// which was a statement about the minifier and not about the bundle: vite 7
// (esbuild) wrote double quotes, vite 8 (rolldown) writes backticks. The two
// route roots stopped matching in the DEMO build and rule 1 said so — but
// rules 3 and 3b assert ABSENCE, so a leaked patient or scenario id in
// backticks would have passed them. The closing quote may be escaped, which is
// how a literal looks inside a JSON string the bundler kept as text.
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
const hasLiteral = (text, s) => new RegExp('["\'`]' + escapeRe(s) + '\\\\?["\'`]').test(text)
// One alternation for a large marker set: a couple of hundred ids, one pass per bundle.
const literalsIn = (text, list) => {
  const found = new Set()
  if (!list.length) return found
  const re = new RegExp('["\'`](' + list.map(escapeRe).join('|') + ')\\\\?["\'`]', 'g')
  for (const m of text.matchAll(re)) found.add(m[1])
  return found
}

// Floors: a dist with a handful of files is a broken build, not a small one.
const FLOOR_FILES = 20
if (demo.files.length < FLOOR_FILES) fail(`demo build has only ${demo.files.length} js/html file(s) (floor ${FLOOR_FILES}) — the build is broken, not clean`)
if (clinical.files.length < FLOOR_FILES / 2) fail(`clinical build has only ${clinical.files.length} js/html file(s) (floor ${FLOOR_FILES / 2}) — the build is broken, not clean`)

// ---- markers, derived ----------------------------------------------------------
// The GUIDE's table: rule 1's markers are its pages and its route roots.
const appSrc = readFileSync(join(appRoot('apps/guide/src'), 'App.tsx'), 'utf8')

// The demo-only pages are the GUIDE's pages plus the Overview and the guide
// layout — derived from data/guideSections.ts and the route table, the way
// check:guide-boundary derives its page set. ⚠️ NOT from the `IS_DEMO ? lazy(`
// declarations: the first version of this gate did that, and a page that lost
// its guard dropped out of the list it was checked against, so the planted
// defect passed. The list must come from something the defect cannot change.
const sectionsSrc = readFileSync(join(appRoot('apps/guide/src'), 'data/guideSections.ts'), 'utf8')
const sectionPaths = [...sectionsSrc.matchAll(/\{\s*path:\s*'([^']+)'/g)].map((m) => m[1])
if (sectionPaths.length < 5) fail(`only ${sectionPaths.length} guide section path(s) parsed from guideSections.ts (floor 5)`)
// ⚠️ Both spellings of a guide route: nested under the layout
// (`path="tools/readiness"`) or a SIBLING of it with the absolute path
// (`path="/guide/tools/:toolRef"`, the tool page — it draws its own header, so
// it cannot sit inside the layout). Same optional prefix check:guide-boundary
// reads; without it the tool page fell out of this list and was classified
// clinical-only, failing both directions at once.
const elementFor = (path) => appSrc.match(new RegExp(`<Route path="(?:/guide/)?${path}" element=\\{<(\\w+)\\s*/>\\}`))?.[1]
const demoOnlyPages = [...new Set(
  [...sectionPaths.map(elementFor), elementFor('/overview'), elementFor('/guide')].filter(Boolean),
)]
if (demoOnlyPages.length < 5) fail(`only ${demoOnlyPages.length} demo-only page element(s) resolved from the route table (floor 5) — the \`<Route path="x" element={<Comp />}>\` shape has changed; teach this gate the new one`)

// Source-level half: every one of them must be declared behind the guard.
// ⚠️ **The source-level half is gone, and it is not a loss.** It used to assert
// each demo-only page was declared `IS_DEMO ? lazy(…) : NotOnThisSurface`, so a
// page that lost its guard was named at the line to fix rather than only as a
// chunk in a bundle. There is no guard to lose now: a page is the guide's
// because it lives in `apps/guide/src/pages`, which is not a property a code
// edit can quietly flip. What remains — the bundle rules below — is the half
// that was always the real proof.

// The two route roots that exist on the demo surface only, as the router sees
// them. Taken from App.tsx so a renamed root fails here rather than matching
// nothing.
const guideRoots = ['/guide', '/overview'].filter((r) => appSrc.includes(`path="${r}"`))
if (guideRoots.length !== 2) fail(`expected App.tsx to register both "/guide" and "/overview" (found ${guideRoots.join(', ') || 'neither'}) — the demo-only roots have moved; teach this gate`)

// The names the caseload shows are derived from the Patient JSON, so that is
// where the names to hunt for in a bundle come from.
const patientsDir = join(repoRoot, 'packages/demo-population/src/patients')
const patientNames = [...new Set(
  readdirSync(patientsDir)
    .filter((f) => /^patient-.*\.json$/.test(f))
    .map((f) => JSON.parse(readFileSync(join(patientsDir, f), 'utf8'))?.name?.[0])
    .map((n) => [...(n?.given ?? []), n?.family].filter(Boolean).join(' '))
    .filter(Boolean),
)]
if (patientNames.length < 10) fail(`only ${patientNames.length} demo patient name(s) parsed from ${patientsDir.replace(repoRoot + '/', '')} (floor 10)`)

console.log(
  `surface: demo ${demo.files.length} file(s), clinical ${clinical.files.length} file(s); ` +
  `${demoOnlyPages.length} demo-only page(s), ${guideRoots.length} demo-only route root(s), ${patientNames.length} patient name(s) to check`,
)

// ---- the check ------------------------------------------------------------------
//
// Three rules now, not one, because the surfaces stopped being "everything" and
// "a subset" on 2026-09-19: the guide dropped the clinical pages and BOTH builds
// dropped the demo population.
const bothWays = (label, present, absent, presentIn, absentFrom) => {
  if (!present) fail(`${label}: not found in the ${presentIn} build either — this marker has stopped matching, so a clean ${absentFrom} build would prove nothing`)
  if (absent) fail(`${label}: present in the ${absentFrom} build`)
}

// RULE 1 — the guide's pages are in the demo build and not the clinical one.
for (const page of demoOnlyPages) {
  const chunk = (b) => b.names.some((n) => new RegExp(`(^|/)${page}-[\\w-]+\\.js$`).test(n))
  bothWays(`demo-only page chunk ${page}-*.js`, chunk(demo), chunk(clinical), 'DEMO', 'CLINICAL')
}
for (const r of guideRoots) {
  const lit = (b) => hasLiteral(b.text, r)
  bothWays(`demo-only route root "${r}"`, lit(demo), lit(clinical), 'DEMO', 'CLINICAL')
}

// RULE 2 — and the SMART apps' pages are in the clinical build and not the guide.
//
// ⚠️ The page list comes from the FILESYSTEM minus rule 1's list, not from the
// `IS_CLINICAL ? lazy(` guards. Same reason the header gives for rule 1: a page
// that loses its guard must not drop out of the list it is checked against.
// ⚠️ Rule 2's list is now literally the CLINICAL APP's pages directory, which
// is stronger than the old "everything minus the guide's" derivation: a page
// is clinical because of the tree it is in, which no guard can change.
const pageFiles = readdirSync(join(appRoot('apps/clinical/src'), 'pages'))
  .filter((f) => f.endsWith('.tsx') && !f.includes('.test.'))
  .map((f) => f.replace(/\.tsx$/, ''))
// ⚠️ There used to be an EXTRA_DEMO_ONLY_PAGES list here holding `ToolTryIt`,
// the one guide page that was not a guideSections entry. The tool page that
// replaced it (2026-09-20) IS declared there, as the parameterised subsection
// `tools/:toolRef`, so it is derived above like every other guide page and the
// side list is gone — a page the derivation cannot see is a page to declare,
// not to hand-list here.
const clinicalOnlyPages = pageFiles.filter((p) => !demoOnlyPages.includes(p))
if (clinicalOnlyPages.length < 5) fail(`only ${clinicalOnlyPages.length} clinical-only page(s) derived from apps/clinical/src/pages (floor 5)`)
for (const page of clinicalOnlyPages) {
  const chunk = (b) => b.names.some((n) => new RegExp(`(^|/)${page}-[\\w-]+\\.js$`).test(n))
  bothWays(`clinical-only page chunk ${page}-*.js`, chunk(clinical), chunk(demo), 'CLINICAL', 'DEMO')
}

// RULE 3 — the demo population is in NEITHER build.
//
// ⚠️ **This one cannot be checked "both ways", and that is why rules 1 and 2 are
// load-bearing beyond themselves.** A marker absent from everything is
// indistinguishable from a marker that has stopped matching — the failure this
// gate's own message warns about. There is no bundle left to find a patient name
// in, so the POSITIVE CONTROL is the page-chunk rules above: they search the same
// two `b.text`/`b.names` corpora with the same helpers, so if they pass, the
// search machinery demonstrably works on both bundles and "absent" means absent.
// If you ever weaken rules 1 or 2, this rule silently becomes unfalsifiable.
//
// ⚠️ **Three names are PROSE, not data, and are allowed in the guide with a
// reason — never a count.**
//
// `data/surfaces.ts`'s DEMO_CHART_PICKS names the three DISCRETE SCENARIOS the
// demo sets out to show — a pathway from zero, a pathway part-way through, and
// a finished one. That is the point of them (Brad, 2026-09-19): they are chosen
// to demonstrate a progression, not merely to be a list of who happens to be in
// the mock EHR. A guide that sends a reader to the host to watch a specific
// scenario cannot do it without saying which patient to open.
//
// They are hand-typed strings, not fixtures: no scenario slice, no resource and
// no MRN travels with them, which is what keeps rule 3's real claim intact. A
// FOURTH name appearing is a leak and fails.
const NAMED_IN_GUIDE_PROSE = new Map([
  ['Marcus Chen', 'DEMO_CHART_PICKS — the "nothing on file" scenario: the whole pathway from zero'],
  ['Sarah Patel', 'DEMO_CHART_PICKS — the "one step in" scenario: risk raised, not yet clarified'],
  ['Maria Alvarez', 'DEMO_CHART_PICKS — the "finished pathway" scenario: a complete ED episode'],
])
for (const name of patientNames) {
  const lit = (b) => hasLiteral(b.text, name)
  if (lit(demo) && !NAMED_IN_GUIDE_PROSE.has(name)) {
    fail(`demo patient "${name}": present in the DEMO build — the adoption guide must carry no patient data`)
  }
  if (!lit(demo) && NAMED_IN_GUIDE_PROSE.has(name)) {
    fail(`demo patient "${name}" is allowed in the guide as prose but is no longer there — delete the NAMED_IN_GUIDE_PROSE entry (was: ${NAMED_IN_GUIDE_PROSE.get(name)})`)
  }
  if (lit(clinical)) fail(`demo patient "${name}": present in the CLINICAL build`)
}

// RULE 3b — and no scenario RESOURCE either.
//
// ⚠️ **A name is the roster's marker, not the scenarios'.** The 14 scenario
// files hold each patient's QuestionnaireResponses, Observations, CarePlans and
// the rest, and carry no display name — so importing
// `scenarios/patient-001.json` into a guide page shipped that patient's whole
// record in the guide bundle with this gate green (2026-10-06). Every scenario
// resource has an id written for the fixture (`p001-phq9-item9`, …) that no
// app module spells, so the ids are the marker. The same positive control as
// rule 3 applies.
const scenarioDir = join(repoRoot, 'packages/demo-population/src/scenarios')
const scenarioIds = new Set()
for (const f of readdirSync(scenarioDir).filter((f) => f.endsWith('.json'))) {
  const scenario = JSON.parse(readFileSync(join(scenarioDir, f), 'utf8'))
  for (const bucket of Object.values(scenario)) {
    if (Array.isArray(bucket)) for (const r of bucket) if (typeof r?.id === 'string') scenarioIds.add(r.id)
  }
}
if (scenarioIds.size < 100) fail(`only ${scenarioIds.size} scenario resource id(s) read from ${rel(scenarioDir)} (floor 100) — the marker set has collapsed`)
for (const [label, b] of [['DEMO', demo], ['CLINICAL', clinical]]) {
  const leaked = [...literalsIn(b.text, [...scenarioIds])]
  if (leaked.length) {
    fail(`${leaked.length} demo scenario resource(s) present in the ${label} build — e.g. ${leaked.slice(0, 3).map((i) => `"${i}"`).join(', ')}. Neither build may carry a patient's record.`)
  }
}

if (failures) {
  console.error(`\nsurface check FAILED (${failures} problem(s)).`)
  process.exit(1)
}
console.log(`\nsurface check passed: ${demoOnlyPages.length} guide page(s) + ${guideRoots.length} route root(s) in the demo build only, ${clinicalOnlyPages.length} SMART-app page(s) in the clinical build only, and ${patientNames.length} demo patient(s) and ${scenarioIds.size} scenario resource(s) in NEITHER.`)
