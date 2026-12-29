/**
 * Three promises the IG makes that SUSHI and the validator do not hold it to:
 * a reader can search for what a role serves, a record can be corrected, and an
 * engine can evaluate the published conditions.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import fhirpath from 'fhirpath'
import r4 from 'fhirpath/fhir-context/r4'
import { describe, expect, it } from 'vitest'
import { buildConformanceIndex, validateResource, type FhirDoc } from '../packages/core/fhir-resource-rules.mjs'
import { SLICE_READS } from '@spier/core/lib/dataSource/chartReads'
import { RISK_TIERS } from '@spier/core/lib/riskEpisode'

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
  output?: object[]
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
  it('finds the three plans that carry conditions', () => {
    expect(PLANS.map(p => p.id).sort()).toEqual(['SPiERClarifyRiskStage', 'SPiERReassessmentSchedule', 'SPiERSuicideSaferCarePathway'])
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

  it('item 9 opens the gate at 1 and not at 0, or with none on file', () => {
    const item9 = (value: number) => bundle({ ...read<object>('Observation-ExamplePHQ9Item9Positive.json'), valueInteger: value })
    const gates = PLANS.flatMap(conditionsOf).filter(e => !e.includes(TIER_EXT))
    expect(gates).toHaveLength(2)
    for (const gate of gates) {
      const opens = (found: object) => holds(gate, { [namesIn(gate)[0]]: found })
      expect([opens(item9(0)), opens(item9(1)), opens(item9(3)), opens(bundle())]).toEqual([false, true, true, false])
    }
  })
})
