#!/usr/bin/env node
/**
 * carePlan-mapper reader gate — does the NESTING each mapper walks match the
 * nesting its Questionnaire declares?
 *
 * ─── Why this is separate from `check:readers` ───────────────────────────────
 *
 * `check-mapper-readers.mjs` asks a different question of a different tree:
 * for the **observation** mappers, does the *value reader* applied to a linkId
 * match that item's declared `type` (#327 — every C-SSRS mapper read a
 * `valueBoolean` no Questionnaire declares)? It scans
 * `packages/core/src/lib/observationMappers` and nothing else, which is why the
 * same family recurred one directory over and no gate saw it (#420).
 *
 * The carePlan mappers do not read values off leaves; they read *structure*.
 * `extractAnswers` walks repeating leaves, `extractPairs` walks a repeating
 * group's two child fields. So the property worth gating is the nesting:
 *
 *   - a linkId read by `extractPairs` must be a `type: group` in the
 *     Questionnaire, and its two fields must be leaves inside it;
 *   - a linkId read by `extractAnswer`/`extractAnswers` must be a LEAF, never a
 *     group — pointing a leaf reader at a group silently returns nothing.
 *
 * ─── What it caught, and would have caught ───────────────────────────────────
 *
 * #418/#419: the Questionnaires declare the Stanley-Brown contact steps and
 * CAMS's `barrier-solution-group` as `type: group, repeats: true`. FHIR renders
 * a repeating group as repeated `item` entries with nested `item[]`, and that is
 * what `@formbox/renderer` emits (verified in a browser). `extractPairs` read
 * only `answer[].item[]` — a shape the HL7 validator rejects with "Items of type
 * question should not have answers". A correctly-filled safety plan produced a
 * well-formed CarePlan with every contact section reading "No … provided.":
 * structurally perfect, clinically empty.
 *
 * ⚠️ **That behaviour is NOT gated here, deliberately.** Whether `extractPairs`
 * still *reads* both nestings is a runtime property, and a static reader cannot
 * tell a live branch from a dead one — `if (undefined) { readPair(item.item) }`
 * contains every token an honest implementation does. Two planted defects
 * proved exactly that against an earlier draft of this file, which is why the
 * rule was removed rather than weakened into something that looks like
 * protection. It is covered where it can actually be observed: the both-shapes
 * cases in `stanleyBrown.test.ts` and `camsStabilization.test.ts`, and the
 * derivation and parity suites. Deleting either branch fails eight of them.
 *
 * ─── Rules ───────────────────────────────────────────────────────────────────
 *
 *   1. Every `extractPairs(items, GROUP, A, B)` — GROUP is a declared `group`;
 *      A and B are declared non-group items. The same for every
 *      `extractEntries(items, GROUP, [A, B, …])`, its N-field generalisation,
 *      whose field list must be an array literal of string literals.
 *   2. Every `extractAnswer(s)(items, LINK)` — LINK is a declared non-group item.
 *   3. Reading nothing is an error. Zero mappers, zero call sites, zero
 *      Questionnaires or an unresolvable linkId argument all fail rather than
 *      pass quietly (#232, #261 — and #420 itself, which was a *scope* that
 *      silently excluded a whole family).
 *
 * A linkId is resolved against the Questionnaire(s) the mapper SERVES, read
 * from `CAREPLAN_MAPPER_BY_QUESTIONNAIRE_URL` (packages/core/src/lib/
 * carePlanMappers/index.ts, loaded through lib/load-core.mjs) — the registry the
 * tool views look their mapper up in.
 *
 * ⚠️ Until 2026-10-06 there was no such registry, so a linkId was resolved
 * across EVERY SPiER Questionnaire, on the argument that the question is binary
 * (group or leaf). That let a mapper read another form's item: `stanleyBrown.ts`
 * reading CRP's `coping-list` passed, and read nothing. A mapper file the
 * registry does not reach is now an error, as is a linkId absent from its own
 * form. If two forms one mapper serves disagree on a linkId, that is an ERROR,
 * not a coin toss — see AMBIGUOUS.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative, resolve } from 'node:path'
import ts from 'typescript'
import { reportFloors } from './lib/floors.mjs'
import { loadCore } from './lib/load-core.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const mapperDir = join(root, 'packages/core/src/lib/carePlanMappers')
const questionnaireDirs = [join(root, 'ig/input/resources/questionnaires')]

let failures = 0
const fail = (msg) => {
  console.error(`✗ ${msg}`)
  failures += 1
}

// --- Questionnaires: linkId → is it a group? --------------------------------

/** @type {Map<string, Map<string, boolean>>} linkId → (questionnaire → isGroup) */
const declaredBy = new Map()
/** Every Questionnaire canonical read. */
const questionnaireUrls = new Set()

function walkQuestionnaire(items, label) {
  for (const item of items ?? []) {
    if (typeof item?.linkId === 'string') {
      if (!declaredBy.has(item.linkId)) declaredBy.set(item.linkId, new Map())
      declaredBy.get(item.linkId).set(label, item.type === 'group')
    }
    walkQuestionnaire(item?.item, label)
  }
}

function loadQuestionnaires(dir) {
  let entries
  try {
    entries = readdirSync(dir)
  } catch {
    return 0
  }
  let n = 0
  for (const entry of entries) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      n += loadQuestionnaires(full)
      continue
    }
    if (!entry.endsWith('.json')) continue
    let doc
    try {
      doc = JSON.parse(readFileSync(full, 'utf8'))
    } catch {
      continue
    }
    if (doc?.resourceType !== 'Questionnaire') continue
    if (doc.url) questionnaireUrls.add(doc.url)
    walkQuestionnaire(doc.item, doc.url ?? relative(root, full))
    n += 1
  }
  return n
}

const questionnaireCount = questionnaireDirs.reduce((n, d) => n + loadQuestionnaires(d), 0)
if (questionnaireCount === 0) {
  fail('no Questionnaires found — every rule below would pass vacuously [treated as a failure]')
}

/**
 * Is this linkId a group? `undefined` when undeclared. Disagreement between
 * forms is an error rather than a guess: it would mean the mapper needs to know
 * WHICH form it is reading, and this gate deliberately does not.
 */
function groupness(linkId, where, served) {
  const all = declaredBy.get(linkId)
  if (!all) return undefined
  const decls = new Map([...all].filter(([q]) => served.has(q)))
  if (decls.size === 0) return undefined
  const values = new Set(decls.values())
  if (values.size > 1) {
    const detail = [...decls].map(([q, g]) => `${q}=${g ? 'group' : 'leaf'}`).join(', ')
    fail(
      `${where}: linkId "${linkId}" is a group in one Questionnaire and a leaf in another (${detail}) — ` +
        'AMBIGUOUS, so this gate cannot judge the read. Give the carePlan mappers a canonical→mapper ' +
        'registry, or rename the linkId.',
    )
    return undefined
  }
  return values.values().next().value
}

// --- Mapper call sites ------------------------------------------------------

const PAIR_READER = 'extractPairs'
const ENTRIES_READER = 'extractEntries'
const LEAF_READERS = new Set(['extractAnswer', 'extractAnswers'])

const mapperFiles = readdirSync(mapperDir)
  .filter(f => f.endsWith('.ts') && !f.endsWith('.test.ts'))
  .filter(f => !['index.ts', 'shared.ts'].includes(f))
  .sort()

if (mapperFiles.length === 0) {
  fail(`no mapper files under ${relative(root, mapperDir)} — nothing was read [treated as a failure]`)
}

let callSites = 0

// --- Which Questionnaire(s) each mapper file serves ------------------------
// The registry is loaded (its VALUES — canonicals and functions); which FILE
// defines each function is a question about source, so it is read from the
// mapper files' own `export function` declarations.
const [carePlanRegistry] = await loadCore(['@spier/core/lib/carePlanMappers'])
const registryEntries = Object.entries(carePlanRegistry.CAREPLAN_MAPPER_BY_QUESTIONNAIRE_URL ?? {})
if (registryEntries.length === 0) {
  fail('CAREPLAN_MAPPER_BY_QUESTIONNAIRE_URL is empty or missing — nothing ties a mapper to its form [treated as a failure]')
}
const fileForExport = new Map()
for (const file of mapperFiles) {
  for (const m of readFileSync(join(mapperDir, file), 'utf8').matchAll(/^export function (\w+)/gm)) {
    fileForExport.set(m[1], file)
  }
}
/** mapper file -> Set(canonical) */
const servedBy = new Map()
for (const [canonical, fn] of registryEntries) {
  const file = fileForExport.get(fn?.name)
  if (!file) {
    fail(`CAREPLAN_MAPPER_BY_QUESTIONNAIRE_URL maps ${canonical} to ${fn?.name ?? '(anonymous)'}, which no mapper file declares as \`export function\``)
    continue
  }
  if (!questionnaireUrls.has(canonical)) {
    fail(`CAREPLAN_MAPPER_BY_QUESTIONNAIRE_URL maps ${canonical}, for which no Questionnaire JSON exists`)
  }
  servedBy.set(file, new Set([...(servedBy.get(file) ?? []), canonical]))
}
for (const file of mapperFiles) {
  if (!servedBy.has(file)) {
    fail(`${relative(root, mapperDir)}/${file} serves no Questionnaire in CAREPLAN_MAPPER_BY_QUESTIONNAIRE_URL — register it, so its reads can be checked against its own form`)
  }
}

/** The string literals of an array-literal argument, or null when it is anything else. */
function literalListArg(call, argIndex) {
  const arg = call.arguments[argIndex]
  if (!arg || !ts.isArrayLiteralExpression(arg)) return null
  return arg.elements.map(e => (ts.isStringLiteral(e) ? e.text : null))
}

/** The literal string at `argIndex`, or null when it cannot be resolved. */
function literalArg(call, argIndex) {
  const arg = call.arguments[argIndex]
  return arg && ts.isStringLiteral(arg) ? arg.text : null
}

for (const file of mapperFiles) {
  const source = readFileSync(join(mapperDir, file), 'utf8')
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const rel = `${relative(root, mapperDir)}/${file}`
  const served = servedBy.get(file) ?? new Set()
  const formsLabel = [...served].map((u) => u.split('/').pop()).join(', ') || '(no registered form)'

  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1
      const where = `${rel}:${line}`

      if (name === PAIR_READER || name === ENTRIES_READER) {
        callSites += 1
        const group = literalArg(node, 1)
        const fields = name === PAIR_READER ? [2, 3].map(i => literalArg(node, i)) : literalListArg(node, 2)
        if (!group || !fields || fields.length === 0 || fields.some(f => !f)) {
          fail(`${where}: ${name}(…) has a non-literal linkId argument this gate cannot resolve — ` +
            'teach the resolver rather than exempting the site [not skipped]')
        } else {
          const g = groupness(group, where, served)
          if (g === undefined) {
            fail(`${where}: ${name} reads "${group}", which its form (${formsLabel}) does not declare`)
          } else if (!g) {
            fail(`${where}: ${name} reads "${group}" as a repeating group, but the Questionnaire ` +
              'declares it a leaf question — the pair fields would never be found')
          }
          for (const field of fields) {
            const fg = groupness(field, where, served)
            if (fg === undefined) {
              fail(`${where}: ${name} reads field "${field}", which its form (${formsLabel}) does not declare`)
            } else if (fg) {
              fail(`${where}: ${name} reads field "${field}", but it is declared a group, not a leaf`)
            }
          }
        }
      } else if (LEAF_READERS.has(name)) {
        callSites += 1
        const link = literalArg(node, 1)
        if (!link) {
          fail(`${where}: ${name}(…) has a non-literal linkId argument this gate cannot resolve — ` +
            'teach the resolver rather than exempting the site [not skipped]')
        } else {
          const g = groupness(link, where, served)
          if (g === undefined) {
            fail(`${where}: ${name} reads "${link}", which its form (${formsLabel}) does not declare`)
          } else if (g) {
            fail(`${where}: ${name} reads "${link}", but the Questionnaire declares it a GROUP. ` +
              'A leaf reader returns nothing for a group — read its children, or use extractPairs.')
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
}

if (callSites === 0) {
  fail('no reader call sites found in any carePlan mapper — the scan read nothing [treated as a failure]')
}
// ⚠️ The zero-check above catches a scan that read NOTHING. It cannot see a scan
// that read a tenth of what it should — a narrowed glob, a partial move, a
// renamed mapper. That is what these floors are for.
reportFloors([
  { source: 'carePlanMappers', dimension: 'reader call site(s)', actual: callSites, floor: 16 },
  { source: 'carePlanMappers', dimension: 'mapper file(s)', actual: mapperFiles.length, floor: 2 },
], fail)

// --- Report -----------------------------------------------------------------
if (failures) {
  console.error(`\ncarePlan-reader check FAILED (${failures} issue(s)).`)
  process.exit(1)
}
console.log(
  `✓ check:careplan-readers: ${callSites} reader call site(s) across ${mapperFiles.length} mapper(s) ` +
    `agree with ${questionnaireCount} Questionnaire(s).`,
)
