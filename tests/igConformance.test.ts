/**
 * Promises the IG makes that SUSHI and the validator do not hold it to: a reader
 * can search for what a role serves, an activity makes the task its profile
 * accepts, a record can be corrected, an engine can evaluate the published
 * conditions, no published text uses SPiER's internal tool numbers, and every
 * published value set is used by something.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import fhirpath from 'fhirpath'
import r4 from 'fhirpath/fhir-context/r4'
import { describe, expect, it } from 'vitest'
import { buildConformanceIndex, validateResource, type FhirDoc } from '../packages/core/fhir-resource-rules.mjs'
import { SLICE_READS } from '@spier/core/lib/dataSource/chartReads'
import { isTaskOpen, RISK_TIERS, SAFETY_TASK_TYPES } from '@spier/core/lib/riskEpisode'

const GENERATED = resolve(__dirname, '../packages/fhir-artifacts/generated')
const read = <T>(name: string): T => JSON.parse(readFileSync(resolve(GENERATED, name), 'utf8')) as T
const all = <T>(type: string): T[] => readdirSync(GENERATED).filter(f => f.startsWith(`${type}-`)).map(f => read<T>(f))

/* What this file reads of each published artifact, and no more. */
interface RoleResource {
  type: string
  interaction: { code: string }[]
  searchParam?: { name: string }[]
}
interface Role {
  rest: { resource: RoleResource[] }[]
}
interface StatusElement {
  path: string
  fixedCode?: string
  patternCode?: string
  binding?: { valueSet?: string }
}
interface Profile {
  id: string
  type: string
  kind: string
  differential: { element: StatusElement[] }
}
interface StatusSet {
  compose: { include: { concept: { code: string }[] }[] }
}
interface Expression {
  name: string
  expression: string
}
interface Action {
  id?: string
  description?: string
  definitionCanonical?: string
  requiredBehavior?: string
  trigger?: { name?: string }[]
  output?: { profile?: string[] }[]
  code?: { coding: { code: string }[] }[]
  condition?: { expression: Expression }[]
  action?: Action[]
}
interface Plan {
  id: string
  description?: string
  extension?: { url: string; valueExpression: Expression }[]
  action?: Action[]
}
interface Episode {
  extension: { url: string; valueCodeableConcept?: { coding: { code: string }[] } }[]
}

/* ─── Searching ─────────────────────────────────────────────── */

const ROLES = ['screening-source-ehr', 'hie-intermediary', 'risk-consumer', 'quality-reporter']
const resourcesOf = (role: string): RoleResource[] => read<Role>(`CapabilityStatement-${role}.json`).rest[0].resource
const declared = (role: string, type: string): string[] =>
  (resourcesOf(role).find(r => r.type === type)?.searchParam ?? []).map(p => p.name)

/** Parameters that shape a result rather than select from it. */
const RESULT_PARAMS = new Set(['_sort', '_count', '_revinclude', '_include'])
const paramsOf = (query: string) =>
  query.split('&').map(p => p.split('=')[0]).filter(p => !RESULT_PARAMS.has(p))

describe('a role that serves searches says which', () => {
  it.each(ROLES)('%s declares parameters exactly where it declares search', role => {
    for (const r of resourcesOf(role)) {
      const searchable = r.interaction.some(i => i.code === 'search-type')
      expect([r.type, (r.searchParam ?? []).length > 0]).toEqual([r.type, searchable])
    }
  })

  it.each(['screening-source-ehr', 'hie-intermediary'])('%s supports every query in Quick Starts', role => {
    const page = readFileSync(resolve(__dirname, '../ig/input/pagecontent/quick-starts.md'), 'utf8')
    const queries = [...page.matchAll(/GET \[base\]\/([A-Za-z]+)\?([^\s`]+)/g)]
    expect(queries.length).toBeGreaterThan(20)
    const missing = queries.flatMap(([, type, query]) =>
      paramsOf(query).filter(p => !declared(role, type).includes(p)).map(p => `${type}?${p}`),
    )
    expect([...new Set(missing)]).toEqual([])
  })

  it('the source supports every search the chart makes', () => {
    const missing = SLICE_READS.flatMap(r =>
      paramsOf(`patient=x${r.params}`).filter(p => !declared('screening-source-ehr', r.type).includes(p)).map(p => `${r.type}?${p}`),
    )
    expect(missing).toEqual([])
  })
})

/* ─── Tasks ─────────────────────────────────────────────────── */

describe('a Safety Task', () => {
  const TASK = 'http://thespierproject.org/fhir/StructureDefinition/spier-safety-task'
  interface Activity { url: string; kind?: string; profile?: string; intent?: string; code?: { coding: { system: string; code: string }[] } }
  const activities = new Map(all<Activity>('ActivityDefinition').map(a => [a.url, a]))
  const steps = all<Plan>('PlanDefinition')
    .flatMap(p => actionsOf(p.action))
    .filter(a => a.output?.some(o => o.profile?.includes(TASK)))
  /** Activities that cover several kinds of task, so the code is chosen when one is recorded. */
  const CODE_CHOSEN_ON_USE = ['TrackOpenSafetyActions']

  it('made by applying an activity conforms: the activity names the profile, intent and code', () => {
    expect(steps.length).toBe(4)
    for (const { definitionCanonical } of steps) {
      const made = activities.get(definitionCanonical!)!
      expect([made.url, made.kind, made.profile, made.intent]).toEqual([made.url, 'Task', TASK, 'plan'])
      const codes = made.code?.coding.map(c => c.code) ?? []
      expect([made.url, codes.length]).toEqual([made.url, CODE_CHOSEN_ON_USE.some(id => made.url.endsWith(id)) ? 0 : 1])
      for (const code of codes) expect(SAFETY_TASK_TYPES.map(t => t.code)).toContain(code)
    }
  })

  it('is overdue in exactly the statuses the app counts as open', () => {
    const { description } = read<{ description: string }>('StructureDefinition-spier-safety-task.json')
    const listed = description.match(/still open \(([^)]*)\)/)![1]
    const statuses = ['draft', 'requested', 'received', 'accepted', 'rejected', 'ready', 'cancelled', 'in-progress', 'on-hold', 'failed', 'completed', 'entered-in-error']
    expect([...listed.matchAll(/`([^`]+)`/g)].map(m => m[1])).toEqual(
      statuses.filter(status => isTaskOpen({ resourceType: 'Task', status })),
    )
  })
})

/* ─── Published words ───────────────────────────────────────── */

describe('published text', () => {
  it('names no internal tool number outside an identifier', () => {
    const found: string[] = []
    const walk = (value: unknown, path: string) => {
      if (typeof value === 'string') { if (/\bTL-\d{3}\b/.test(value) && !path.includes('.identifier')) found.push(path) }
      else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`)
    }
    const files = readdirSync(GENERATED).filter(f => f.endsWith('.json'))
    expect(files.length).toBeGreaterThan(200)
    for (const f of files) walk(read(f), f)
    expect(found).toEqual([])
  })
})

/* ─── Correcting ────────────────────────────────────────────── */

describe('a record that conforms can still be corrected', () => {
  const profiles = all<Profile>('StructureDefinition').filter(d => d.kind === 'resource')

  it('no profile fixes status to one code, and every status set admits entered-in-error', () => {
    expect(profiles.length).toBeGreaterThan(25)
    const locked: string[] = []
    for (const p of profiles) {
      const status = p.differential.element.find(e => e.path === `${p.type}.status`)
      if (status?.fixedCode ?? status?.patternCode) locked.push(p.id)
      const set = status?.binding?.valueSet
      if (!set?.startsWith('http://thespierproject.org')) continue
      const codes = read<StatusSet>(`ValueSet-${set.split('/').pop()}.json`).compose.include.flatMap(i => i.concept.map(c => c.code))
      if (!codes.includes('entered-in-error')) locked.push(`${p.id} (${set})`)
    }
    expect(locked).toEqual([])
  })

  it.each([
    ['Observation-ExamplePHQ9Item9Positive', ['final', 'amended', 'corrected', 'entered-in-error'], 'preliminary'],
    ['CarePlan-ExampleCrisisResponsePlan', ['active', 'completed', 'revoked', 'entered-in-error'], 'draft'],
  ])('the mock EHR and the scenario gate read the status set on %s', (name, accepted, refused) => {
    const index = buildConformanceIndex([...all<FhirDoc>('StructureDefinition'), ...all<FhirDoc>('ValueSet'), ...all<FhirDoc>('CodeSystem')])
    const example = read<FhirDoc>(`${name}.json`)
    const problems = (status: string) =>
      validateResource({ ...example, status }, { expectedType: String(example.resourceType), patientId: 'example', index }).filter(m => m.includes('.status'))
    for (const status of accepted) expect(problems(status)).toEqual([])
    expect(problems(refused).join()).toMatch(/not in the required binding/)
  })
})

/* ─── Evaluating ────────────────────────────────────────────── */

const VARIABLE = 'http://hl7.org/fhir/StructureDefinition/variable'
const variablesOf = (plan: Plan): Expression[] =>
  (plan.extension ?? []).filter(e => e.url === VARIABLE).map(e => e.valueExpression)
const actionsOf = (actions: Action[] = []): Action[] => actions.flatMap(a => [a, ...actionsOf(a.action)])
const conditionsOf = (plan: Plan): string[] =>
  actionsOf(plan.action).flatMap(a => (a.condition ?? []).map(c => c.expression.expression))
const namesIn = (expression: string) => [...expression.matchAll(/%([A-Za-z]\w*)/g)].map(m => m[1])

const PLANS = all<Plan>('PlanDefinition').filter(p => conditionsOf(p).length > 0)
const bundle = (...resources: object[]) => ({ resourceType: 'Bundle', type: 'searchset', entry: resources.map(resource => ({ resource })) })

/** Whether a condition holds, with its variables bound to what their queries found. */
const holds = (expression: string, variables: Record<string, object>) =>
  (fhirpath.evaluate({}, expression, variables, r4) as unknown[])[0] === true

describe('a stage is a menu, not an order set', () => {
  const STAGES = all<Plan>('PlanDefinition').filter(p => p.id.endsWith('Stage'))

  it('finds the eight', () => {
    expect(STAGES).toHaveLength(8)
  })

  it.each(STAGES.map(p => [p.id, p] as const))('%s marks every activity optional, and nothing else', (_id, plan) => {
    const actions = actionsOf(plan.action)
    expect(actions.length).toBeGreaterThan(0)
    for (const a of actions) expect([a.id, a.requiredBehavior]).toEqual([a.id, a.definitionCanonical ? 'could' : undefined])
  })

  it.each(STAGES.map(p => [p.id, p] as const))('%s calls no activity with a published output a placeholder', (_id, plan) => {
    expect(plan.description).not.toMatch(/placeholder/i)
    for (const a of actionsOf(plan.action).filter(x => x.output)) expect(a.description).not.toMatch(/placeholder/i)
  })
})

describe('an engine can evaluate the published conditions', () => {
  it('finds the four plans that carry conditions', () => {
    expect(PLANS.map(p => p.id).sort()).toEqual([
      'SPiEREDSuicideCarePathway',
      'SPiERInpatientSuicideCarePathway',
      'SPiERReassessmentSchedule',
      'SPiERSuicideSaferCarePathway',
    ])
  })

  it.each(PLANS.map(p => [p.id, p] as const))('%s declares every variable it uses', (_id, plan) => {
    const variables = variablesOf(plan)
    const used = new Set(conditionsOf(plan).flatMap(namesIn))
    expect([...used].sort()).toEqual(variables.map(v => v.name).sort())
    for (const v of variables) {
      // `subject` is a parameter of $apply, the one name an engine supplies.
      expect(namesIn(v.expression)).toEqual(['subject'])
      const [type, query] = v.expression.split('?')
      for (const p of paramsOf(query)) expect(declared('screening-source-ehr', type)).toContain(p)
    }
  })

  const EPISODE = read<Episode>('EpisodeOfCare-ExampleActiveSuicideRiskEpisode.json')
  const TIER_EXT = 'http://thespierproject.org/fhir/StructureDefinition/episode-current-risk-tier'
  const episodeAt = (tier: string) => {
    const episode = structuredClone(EPISODE)
    episode.extension.find(e => e.url === TIER_EXT)!.valueCodeableConcept!.coding[0].code = tier
    return bundle(episode)
  }
  const branchesFor = (plan: Plan, episode: object) =>
    actionsOf(plan.action)
      .filter(a => a.condition?.some(c => c.expression.expression.includes(TIER_EXT) && holds(c.expression.expression, { episode })))
      .map(a => a.code?.[0].coding[0].code)

  it.each(RISK_TIERS.map(t => t.code))('at %s risk, only that tier applies', tier => {
    const [schedule, pathway] = ['SPiERReassessmentSchedule', 'SPiERSuicideSaferCarePathway'].map(id => PLANS.find(p => p.id === id)!)
    expect(branchesFor(pathway, episodeAt(tier))).toEqual(tier === 'no-risk' ? [] : [tier])
    expect(branchesFor(schedule, episodeAt(tier))).toEqual(['low', 'moderate', 'high'].includes(tier) ? [tier] : [])
    expect(branchesFor(pathway, bundle())).toEqual([])
  })

  describe('a setting pathway says which patients each step is for', () => {
    const setting = (id: string) => PLANS.find(p => p.id === id)!
    const gate = actionsOf(setting('SPiERSuicideSaferCarePathway').action).find(a => a.id === 'assess-risk')!.condition![0].expression.expression
    const gatedOnScreen = (plan: Plan) =>
      actionsOf(plan.action).filter(a => a.condition?.some(c => c.expression.expression === gate)).map(a => a.id)
    /** Steps an engine orders for every patient: no condition or `could` on the step or above it. */
    const forEveryone = (actions: Action[] = []): (string | undefined)[] =>
      actions.flatMap(a => (a.condition || a.requiredBehavior === 'could' ? [] : [a.id, ...forEveryone(a.action)]))

    it('in the emergency department, only screening is for every patient', () => {
      const ed = setting('SPiEREDSuicideCarePathway')
      expect(forEveryone(ed.action)).toEqual(['ed-screen-at-triage', 'ed-administer-asq', 'ed-administer-cssrs-screener'])
      expect(gatedOnScreen(ed)).toEqual(['ed-immediate-safety', 'ed-assess', 'ed-while-in-department', 'ed-discharge', 'ed-follow-up'])
      expect(actionsOf(ed.action).find(a => a.id === 'ed-admit-or-transfer')?.requiredBehavior).toBe('could')
    })

    it('in inpatient care, the full assessment and the per-shift reassessment are not', () => {
      const inpatient = setting('SPiERInpatientSuicideCarePathway')
      expect(gatedOnScreen(inpatient)).toEqual(['inpatient-admission-assessment'])
      expect(forEveryone(inpatient.action)).toEqual([
        'inpatient-admission-screen', 'inpatient-administer-cssrs-screener',
        'inpatient-during-stay', 'inpatient-universal-precautions', 'inpatient-physician-evaluation',
        'inpatient-safety-planning', 'inpatient-lethal-means', 'inpatient-safety-plan',
        'inpatient-active-treatment',
        'inpatient-discharge', 'inpatient-discharge-reassessment', 'inpatient-cosigned-plan',
        'inpatient-means-confirmation', 'inpatient-discharge-packet',
        'inpatient-transition', 'inpatient-follow-up-appointment',
      ])
    })

    it('per-shift reassessment applies at high and imminent risk only', () => {
      const step = actionsOf(setting('SPiERInpatientSuicideCarePathway').action).find(a => a.id === 'inpatient-per-shift-reassessment')!
      const applies = (episode: object) => holds(step.condition![0].expression.expression, { episode })
      expect(RISK_TIERS.map(t => t.code).filter(tier => applies(episodeAt(tier)))).toEqual(['high', 'imminent'])
      expect(applies(bundle())).toBe(false)
    })
  })

  describe('the positive-screen gate', () => {
    const step = PLANS.flatMap(p => actionsOf(p.action)).find(a => a.id === 'assess-risk')!
    const gate = step.condition![0].expression.expression
    const opens = (found: { item9?: number; concepts?: object[] }) =>
      holds(gate, {
        latestItem9: found.item9 === undefined
          ? bundle()
          : bundle({ ...read<object>('Observation-ExamplePHQ9Item9Positive.json'), valueInteger: found.item9 }),
        riskConcepts: bundle(...(found.concepts ?? [])),
      })
    /** The parts of a risk concept the gate reads. */
    const concept = (interpretation: 'POS' | 'NEG', stage = 'identify-possible-risk', effectiveDateTime = '2026-12-01T10:00:00Z') => ({
      resourceType: 'Observation',
      meta: { tag: [{ system: 'http://thespierproject.org/fhir/CodeSystem/spier-pathway-stage', code: stage }] },
      status: 'final',
      effectiveDateTime,
      interpretation: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: interpretation }] }],
    })

    it('is one condition behind two triggers, and no stage carries a trigger', () => {
      expect(step.condition).toHaveLength(1)
      expect(step.trigger?.map(t => t.name)).toEqual(['positiveScreenConcept', 'phq9Item9Observation'])
      const stages = all<Plan>('PlanDefinition').filter(p => p.id.endsWith('Stage'))
      expect(stages.flatMap(p => actionsOf(p.action)).filter(a => a.trigger)).toEqual([])
    })

    it('opens on item 9 at 1 and not at 0, or with nothing on file', () => {
      expect([0, 1, 3].map(item9 => opens({ item9 }))).toEqual([false, true, true])
      expect(opens({})).toBe(false)
    })

    it('opens on a positive screen from any instrument, and not on a negative one', () => {
      expect(opens({ concepts: [concept('POS')] })).toBe(true)
      expect(opens({ concepts: [concept('NEG')] })).toBe(false)
      expect(opens({ item9: 0, concepts: [concept('POS')] })).toBe(true)
    })

    it('does not open on a positive assessment', () => {
      expect(opens({ concepts: [concept('POS', 'clarify-risk')] })).toBe(false)
      expect(opens({ concepts: [concept('POS', 'clarify-risk', '2026-12-02T10:00:00Z'), concept('NEG')] })).toBe(false)
      expect(opens({ concepts: [concept('NEG', 'clarify-risk', '2026-12-02T10:00:00Z'), concept('POS')] })).toBe(true)
    })

    it('reads the latest screen, and any positive one where screens share a time', () => {
      expect(opens({ concepts: [concept('NEG', undefined, '2026-12-02T10:00:00Z'), concept('POS')] })).toBe(false)
      expect(opens({ concepts: [concept('NEG'), concept('POS')] })).toBe(true)
      expect(opens({ concepts: [concept('POS'), concept('NEG')] })).toBe(true)
    })
  })
})

/* ─── Value sets ────────────────────────────────────────────── */

/**
 * A value set has an effect only where something points at it. Thirteen that
 * nothing pointed at were published until 2026-12-30, some saying they triggered
 * a stage, and a reader takes everything in a specification to matter. The
 * ImplementationGuide lists every artifact, so being named there is not a use.
 */
describe('every published value set is used', () => {
  const IG_INPUT = resolve(__dirname, '../ig/input')
  const filesUnder = (dir: string, ext: string) =>
    readdirSync(resolve(IG_INPUT, dir), { recursive: true, encoding: 'utf8' })
      .filter(f => f.endsWith(ext))
      .map(f => readFileSync(resolve(IG_INPUT, dir, f), 'utf8'))
  const documents = [
    ...readdirSync(GENERATED)
      .filter(f => f.endsWith('.json') && !f.startsWith('ImplementationGuide-'))
      .map(f => readFileSync(resolve(GENERATED, f), 'utf8')),
    ...filesUnder('resources', '.json'),
    ...filesUnder('cql', '.cql'),
  ]
  const urls = documents
    .filter(text => text.startsWith('{'))
    .map(text => JSON.parse(text) as { resourceType: string; url: string })
    .filter(doc => doc.resourceType === 'ValueSet')
    .map(doc => doc.url)

  it('reads real value sets', () => {
    expect(urls.length).toBeGreaterThan(15)
  })

  it.each(urls)('%s', url => {
    // One id can begin another (`cams-ssf` / `cams-ssf-…`), so match the whole of it.
    const named = new RegExp(`${url.replace(/[.]/g, '\\.')}(?![\\w-])`)
    const users = documents.filter(text => named.test(text) && !text.includes(`"url": "${url}"`))
    expect(users.length, 'nothing published refers to this value set: remove it, or bind it').toBeGreaterThan(0)
  })
})
