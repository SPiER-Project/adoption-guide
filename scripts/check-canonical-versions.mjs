#!/usr/bin/env node
/**
 * One version for the whole IG: every artifact is published at the version in
 * `ig/sushi-config.yaml`, so nothing here may claim another one.
 *
 * The IG Publisher OVERWRITES the version of every canonical resource with the
 * IG's (`apply-version`). Until 2026-12-22 the sources carried versions of
 * their own (`1.0.0`, `2.0.0`, `1.1.0-pilot`) and the ActivityDefinitions pinned
 * them, so all 20 pinned references in the published package named a version
 * that existed nowhere, and the publisher skipped validating the Stanley-Brown
 * example against its form. `check:catalog` compared each pin with the SOURCE
 * version, which agreed, and stayed green.
 *
 *   A. `apply-version: true` is stated in sushi-config.yaml. The base template
 *      supplies it anyway; without it, this gate's premise is an assumption.
 *   B. a canonical resource that declares a `version` declares the IG's. The app
 *      reads these files, and stamps a Questionnaire's version on every form it
 *      saves.
 *   C. a SPiER canonical pinned with `|version` pins the IG's — in the compiled
 *      resources, the hand-authored ones, the demo patients and the fixtures.
 *
 * It reads sources and SUSHI's output, not the published package: a publisher
 * that stopped honouring `apply-version` would pass here.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { CONFIG, FSH_GENERATED, ROOT, makeBail, parsePathResource, readConfig, rel } from './lib/ig-config.mjs'

const bail = makeBail('check-canonical-versions')
const config = readConfig()

const igVersion = /^version:\s*(\S+)\s*$/m.exec(config)?.[1]
if (!igVersion) bail(`no top-level \`version:\` in ${rel(CONFIG)}`)
if (!/^ {2}apply-version:\s*true\s*$/m.test(config)) {
  bail(`\`apply-version: true\` is not under \`parameters:\` in ${rel(CONFIG)} — the published versions would be the sources' own`)
}

const HAND_AUTHORED = parsePathResource(config, bail).map(({ dir }) => join(ROOT, 'ig', dir))
const PINS_ONLY = [join(ROOT, 'packages/demo-population/src'), join(ROOT, 'scripts/fixtures')]

// A SPiER canonical followed by a dotted version. A search token
// (`…/CodeSystem/x|code`) is not one.
const PIN = /http:\/\/thespierproject\.org\/fhir\/[^"|\s]+\|(\d+\.\d[\w.-]*)/g

const problems = []
let versions = 0
let files = 0
for (const dir of [FSH_GENERATED, ...HAND_AUTHORED, ...PINS_ONLY]) {
  if (!existsSync(dir)) bail(`${rel(dir)} does not exist — compile the IG first (npm run copy-fhir)`)
  const names = readdirSync(dir, { recursive: true }).filter((n) => n.endsWith('.json'))
  for (const name of names) {
    const file = join(dir, name)
    const text = readFileSync(file, 'utf8')
    files++
    for (const [pinned, version] of text.matchAll(PIN)) {
      if (version !== igVersion) problems.push(`${rel(file)}: pins ${pinned}`)
    }
    const resource = JSON.parse(text)
    if (PINS_ONLY.includes(dir) || typeof resource.url !== 'string' || resource.version === undefined) continue
    versions++
    if (resource.version !== igVersion) {
      problems.push(`${rel(file)}: ${resource.resourceType}/${resource.id} declares version "${resource.version}"`)
    }
  }
}

// Floors, well under today's counts: a scan that read nothing must not pass.
if (files < 200 || versions < 60) bail(`read ${files} file(s) and ${versions} version(s) — a tree has moved`)

if (problems.length) {
  bail(
    `${problems.length} version(s) that will not exist once published (the IG publishes everything at ${igVersion}):\n\n` +
      `  ${problems.join('\n  ')}\n\n` +
      `  Use "${igVersion}" for a resource's version, and leave the |version off a reference.`,
  )
}
console.log(`✓ check-canonical-versions: ${versions} declared version(s) and every pin match the IG's ${igVersion} (${files} files).`)
