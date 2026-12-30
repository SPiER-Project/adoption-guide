#!/usr/bin/env node
/**
 * RUN the four instrument → risk-tier StructureMaps over every value their
 * instrument can produce, and hold the output to what SPiER's runtime derives.
 * The maps are drafts (`ig/drafts/`); the IG stopped publishing them 2026-12-30.
 *
 * ─── Why this exists ────────────────────────────────────────────────────────
 *
 * Until 2026-12-22 nothing executed these maps. `check-fml.mjs` compiled them,
 * `riskConcept.test.ts` read their thresholds out of the text, and the IG
 * Publisher type-checked them; all three were green while, as published:
 *
 *   - the ASQ and C-SSRS maps threw in every engine tried ("Unable to translate
 *     source CodeableConcept", in matchbox 5.0.3 and in the HL7 validator);
 *   - all four assigned `reference(src)`, a string, to `derivedFrom` itself, so
 *     matchbox wrote `[null]` where the profile requires a reference.
 *
 * ─── What it does ───────────────────────────────────────────────────────────
 *
 * Starts ONE validator server and posts every case to its /transform endpoint
 * (starting the validator per case costs ~25 s each). Each output is compared
 * with core's own `riskConceptFor`, and one output per map is validated against
 * the risk-concept profile. ASQ and C-SSRS cases are their ConceptMap's rows, so
 * a new row is a new case.
 *
 * ─── What it cannot see ─────────────────────────────────────────────────────
 *
 *   - Another engine. This is the HL7 one; matchbox was run by hand (see
 *     ig/drafts/README.md).
 *   - Whether a tier is clinically right. It proves the map and the app agree.
 *   - A source the maps should refuse (retracted, unscored, unknown code). That
 *     behaviour is undecided and listed in the same README.
 *
 * Usage:  node scripts/check-risk-maps.mjs [--tx <url>] [--jar <path>]
 * Needs:  Java 17+, network (the transform engine refuses `-tx n/a`), a root
 *         `npm install`, and `npm run copy-fhir`.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { argValue, die } from './lib/cli.mjs'
import { loadCore } from './lib/load-core.mjs'
import { FHIR_VERSION, VALIDATOR_PACKAGE_DEPS, resolveValidatorJar } from './lib/validator-jar.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const RESOURCES = join(root, 'ig/fsh-generated/resources')
const MAPS = join(root, 'ig/drafts')
const tx = argValue('--tx') ?? process.env.SPIER_FHIR_TX ?? 'https://tx.fhir.org'
const STARTUP_MS = 120_000

if (!existsSync(RESOURCES)) die('ig/fsh-generated/resources does not exist — run `npm run copy-fhir` first.')
const resource = (name, dir = RESOURCES) => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'))

// --- Cases -----------------------------------------------------------------
const integers = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ label: String(from + i), value: { valueInteger: from + i } }))
const conceptMapRows = id =>
  resource(`ConceptMap-${id}`, MAPS).group.flatMap(g =>
    g.element.map(e => ({
      label: e.code,
      value: { valueCodeableConcept: { coding: [{ system: g.source, code: e.code }] } },
    })),
  )

/** `count` is the instrument's whole range: a case list that shrinks must fail, not pass quietly. */
const MAP_CASES = [
  { map: 'PHQ9Item9ToSuicideRiskConcept', example: 'ExamplePHQ9Item9Positive', values: integers(0, 3), count: 4 },
  { map: 'SBQRTotalScoreToSuicideRiskConcept', example: 'ExampleSBQRTotalScore9', values: integers(3, 18), count: 16 },
  { map: 'ASQResultToSuicideRiskConcept', example: 'ExampleASQResultAcutePositive', values: conceptMapRows('ASQDispositionToRiskTier'), count: 3 },
  { map: 'CSSRSRiskLevelToSuicideRiskConcept', example: 'ExampleCSSRSScreenerHighRisk', values: conceptMapRows('CSSRSRiskLevelToRiskTier'), count: 4 },
]

function casesFor({ map, example, values, count }) {
  if (values.length < count) die(`${map}: ${values.length} value(s) to run, expected at least ${count}`)
  const base = resource(`Observation-${example}`)
  const cases = values.map(({ label, value }) => ({ label, source: { ...base, id: `case-${label}`, ...value } }))
  // The published example Observation as it stands: the C-SSRS one carries a second, LOINC
  // coding that its ConceptMap does not cover.
  cases.push({ label: 'published example', source: base })
  const codings = base.valueCodeableConcept?.coding
  if (codings?.length > 1) {
    const reversed = { ...base.valueCodeableConcept, coding: [...codings].reverse() }
    cases.push({ label: 'codings reversed', source: { ...base, valueCodeableConcept: reversed } })
  }
  const { effectiveDateTime, ...undated } = base
  cases.push({ label: 'effectivePeriod', source: { ...undated, effectivePeriod: { start: effectiveDateTime, end: effectiveDateTime } } })
  return cases
}

/** What a consumer reads, without displays: an engine may or may not fill those in. */
function comparable(o) {
  const codes = concept => concept?.coding?.map(c => `${c.system}|${c.code}`)
  return {
    status: o.status,
    code: codes(o.code),
    category: o.category?.map(codes),
    value: codes(o.valueCodeableConcept),
    interpretation: o.interpretation?.map(codes),
    subject: o.subject,
    performer: o.performer,
    effectiveDateTime: o.effectiveDateTime,
    effectivePeriod: o.effectivePeriod,
    derivedFrom: o.derivedFrom,
  }
}

// --- Server ----------------------------------------------------------------
const freePort = () =>
  new Promise((ok, no) => {
    const s = createServer()
    s.once('error', no)
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => ok(port))
    })
  })

const [{ riskConceptFor, RISK_CONCEPT_PROFILE }] = await loadCore(['@spier/core/lib/riskConcept'])
const jar = await resolveValidatorJar({ explicitPath: argValue('--jar') }).catch(err => die(err.message))
const port = await freePort()
const server = spawn('java', [
  '-jar', jar, 'server', String(port),
  '-version', FHIR_VERSION,
  '-tx', tx,
  ...VALIDATOR_PACKAGE_DEPS.flatMap(p => ['-ig', p]),
  '-ig', RESOURCES,
  '-ig', MAPS,
])
let log = ''
let exited = false
for (const stream of [server.stdout, server.stderr]) stream.on('data', d => (log += d))
server.on('error', err => { log += err.message; exited = true })
server.on('exit', () => (exited = true))
process.on('exit', () => server.kill())

const base = `http://127.0.0.1:${port}`
// Any answer means it is listening: it opens the port only once every package is loaded.
const deadline = Date.now() + STARTUP_MS
while (!(await fetch(`${base}/version`).then(() => true, () => false))) {
  if (exited || Date.now() > deadline) die(`the validator server did not start.\n${log.slice(-2000)}`)
  await new Promise(r => setTimeout(r, 500))
}

async function post(path, body) {
  const headers = { 'Content-Type': 'application/fhir+json', Accept: 'application/fhir+json' }
  const res = await fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body) })
  return res.json()
}
const issueText = outcome =>
  (outcome.issue ?? []).map(i => i.details?.text ?? i.diagnostics).filter(Boolean).join('; ') || 'no detail given'

// --- Run -------------------------------------------------------------------
const problems = []
let ran = 0
for (const spec of MAP_CASES) {
  const before = problems.length
  const cases = casesFor(spec)
  let last
  for (const { label, source } of cases) {
    ran++
    const out = await post(`/transform?map=${encodeURIComponent(`http://thespierproject.org/fhir/StructureMap/${spec.map}`)}`, source)
    if (out.resourceType !== 'Observation') {
      problems.push(`${spec.map} · ${label}: did not run — ${issueText(out)}`)
      continue
    }
    last = out
    // The runtime sets no performer; the map carries the source's.
    const expected = comparable({ ...riskConceptFor(source), performer: source.performer })
    const actual = comparable(out)
    for (const key of Object.keys(expected)) {
      if (isDeepStrictEqual(actual[key], expected[key])) continue
      problems.push(`${spec.map} · ${label}: ${key} is ${JSON.stringify(actual[key])}, the app derives ${JSON.stringify(expected[key])}`)
    }
  }
  if (last) {
    const outcome = await post(`/validateResource?profile=${encodeURIComponent(RISK_CONCEPT_PROFILE)}`, last)
    if (outcome.resourceType !== 'OperationOutcome') problems.push(`${spec.map}: the profile check returned no OperationOutcome`)
    const errors = { issue: (outcome.issue ?? []).filter(i => i.severity === 'error' || i.severity === 'fatal') }
    if (errors.issue.length) problems.push(`${spec.map}: output does not conform to the risk concept — ${issueText(errors)}`)
  }
  console.log(`  ${problems.length === before ? '✓' : '✗'} ${spec.map}: ${cases.length} case(s)`)
}

if (problems.length) die(`${problems.length} problem(s):\n\n${problems.map(p => `  • ${p}`).join('\n')}`)
console.log(`\n✓ ${ran} case(s) across ${MAP_CASES.length} maps give the tier the app derives, and conform to the risk concept.`)
process.exit(0)
