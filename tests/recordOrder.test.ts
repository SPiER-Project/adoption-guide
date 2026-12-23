/**
 * A patient's risk and next step, on the chart, the caseload and the CDS cards,
 * may not depend
 * on the order a server lists the records in. FHIR search promises no order, and one visit can
 * record two risk levels at one instant.
 */
import { describe, expect, it } from 'vitest'
import { POPULATION_SCENARIOS } from '@spier/demo-population'
import { RISK_CONCEPT_PROFILE } from '@spier/core/lib/riskConcept'
import { assembleSlice, emptyBuckets } from '@spier/core/lib/dataSource/chartSlice'
import { deriveFromResponse } from '@spier/core/lib/deriveFromResponse'
import { RISK_LEVEL_ORDER } from '@spier/core/lib/observationMappers'
import { buildCdsCards } from '@spier/core/lib/cdsHooks/cards'
import { latestRiskConceptTier } from '@spier/core/lib/cdsHooks/problemListCard'
import { evaluatePathway } from '@spier/core/lib/pathwayEvaluation'
import { PATHWAY_STAGE_SYSTEM } from '@spier/core/lib/patientPathway'
import { deriveRegistryRow, type RegistryPatient } from '@spier/core/lib/registry'
import { RISK_TIERS, RISK_TIER_SYSTEM } from '@spier/core/lib/riskEpisode'
import type { ObservationResource, PatientSlice } from '@spier/core/types/fhir'
import { BOUNDARY_PATIENTS } from './cql/boundaryPatients'

const NOW = new Date('2026-09-21T12:00:00.000Z')
const PATIENT = { id: 'p', name: 'P' } as unknown as RegistryPatient
const AT = '2026-09-18T10:00:00.000Z'

const reversed = (s: PatientSlice): PatientSlice =>
  Object.fromEntries(
    Object.entries(s).map(([key, bucket]) => [key, Array.isArray(bucket) ? (bucket as unknown[]).slice().reverse() : bucket]),
  ) as unknown as PatientSlice

/** Everything the three surfaces say about a patient. */
const said = (s: PatientSlice) => ({
  chart: evaluatePathway(s, { now: NOW }),
  row: deriveRegistryRow(PATIENT, s, NOW),
  // A card's uuid is minted per call, so it is left out.
  cards: buildCdsCards({ record: s, isToolEnabled: () => true, evaluation: { now: NOW } }).map(card => ({ ...card, uuid: '' })),
})

const EMPTY = assembleSlice(emptyBuckets())

const recorded = (tier: string, at = AT, stage = 'clarify-risk'): ObservationResource =>
  ({
    resourceType: 'Observation',
    id: `${tier}-${stage}-${at}`,
    status: 'final',
    meta: {
      profile: [RISK_CONCEPT_PROFILE],
      tag: [{ system: PATHWAY_STAGE_SYSTEM, code: stage }],
    },
    effectiveDateTime: at,
    valueCodeableConcept: { coding: [{ system: RISK_TIER_SYSTEM, code: tier }] },
  }) as unknown as ObservationResource

const chart = (...observations: ObservationResource[]): PatientSlice => ({ ...EMPTY, observations })

const TIERS = RISK_TIERS.map(t => t.code)
const PAIRS = TIERS.flatMap((lower, i) => TIERS.slice(i + 1).map(higher => [lower, higher] as const))

describe('the order records arrive in changes nothing', () => {
  it.each([
    ...Object.entries(POPULATION_SCENARIOS).map(([id, s]) => [id, s as unknown as PatientSlice] as const),
    ...BOUNDARY_PATIENTS.map(p => [p.id, p.slice] as const),
  ])('for %s', (_id, slice) => {
    expect(said(reversed(slice))).toEqual(said(slice))
  })

  it.each(PAIRS)('for %s and %s risk recorded at one instant', (lower, higher) => {
    const tied = chart(recorded(lower), recorded(higher))
    expect(said(tied).chart.tier?.code).toBe(higher)
    expect(latestRiskConceptTier(tied.observations)?.code).toBe(higher)
    expect(said(reversed(tied))).toEqual(said(tied))
  })

  it.each(['identify-possible-risk', 'clarify-risk'])('for one tier two %s forms recorded at one instant', stage => {
    const form = (id: string) => ({
      id,
      questionnaireName: id,
      completedAt: AT,
      resource: { resourceType: 'QuestionnaireResponse', id, status: 'completed', authored: AT },
    })
    const from = (id: string) => ({
      ...recorded('high', AT, stage),
      id: `result-${id}`,
      interpretation: [{ coding: [{ code: 'POS' }] }],
      derivedFrom: [{ reference: `QuestionnaireResponse/${id}` }],
    })
    const tied = { ...chart(from('Form A'), from('Form B')), responses: [form('Form A'), form('Form B')] } as unknown as PatientSlice
    expect(said(tied).chart.reason).toMatch(/Form [AB]/)
    expect(said(reversed(tied)).chart).toEqual(said(tied).chart)
  })
})

describe('the problem-list card reads the tier the pathway reads', () => {
  /** A tier dated by something other than `effectiveDateTime`, as another system may write it. */
  const dated = (tier: string, when: object) => ({ ...recorded(tier), effectiveDateTime: undefined, ...when }) as ObservationResource
  const LATER = '2026-09-19T10:00:00.000Z'

  it.each([
    ['issued', { issued: LATER }],
    ['effectivePeriod', { effectivePeriod: { start: LATER } }],
  ])('when the newest is dated by %s', (_name, when) => {
    const slice = chart(dated('high', when), recorded('low'))
    expect(said(slice).chart.tier?.code).toBe('high')
    expect(latestRiskConceptTier(slice.observations)?.code).toBe('high')
  })

  it('and still prompts off an undated tier when no other is on file', () => {
    expect(latestRiskConceptTier([dated('high', {})])).toEqual({ code: 'high', display: undefined, effective: undefined })
    expect(latestRiskConceptTier([dated('high', {}), recorded('low')])?.code).toBe('low')
    expect(latestRiskConceptTier([dated('low', {}), dated('high', {})])?.code).toBe('high')
  })
})

describe('a tie inside a run of one tier', () => {
  const EARLIER = '2026-09-10T10:00:00.000Z'
  const plan = {
    resourceType: 'CarePlan',
    id: 'plan',
    status: 'active',
    created: '2026-09-12T10:00:00.000Z',
    meta: { tag: [{ system: PATHWAY_STAGE_SYSTEM, code: 'document-safety-actions' }] },
  }

  it('does not restart the run, so a safety plan on file still counts', () => {
    const slice = {
      ...chart(recorded('high', EARLIER), recorded('high'), recorded('low')),
      carePlans: [plan],
    } as unknown as PatientSlice
    for (const s of [slice, reversed(slice)]) {
      const { primary, alsoDue } = said(s).chart
      expect([primary, ...alsoDue].map(o => o?.kind)).not.toContain('safety-plan')
    }
  })
})

describe('two forms of one instrument completed at one instant', () => {
  it('keep the more severe alert', () => {
    // Real demo forms: the first instrument answered at two different levels.
    const forms = Object.values(POPULATION_SCENARIOS).flatMap(s => s.responses.map(r => r.resource))
    const levelOf = (r: (typeof forms)[number]) => deriveFromResponse(r)?.riskAlert
    const pair = forms.flatMap(a => forms.map(b => [a, b] as const)).find(([a, b]) => {
      const [x, y] = [levelOf(a), levelOf(b)]
      return x && y && x.tool === y.tool && RISK_LEVEL_ORDER[x.level] < RISK_LEVEL_ORDER[y.level]
    })
    if (!pair) throw new Error('no demo instrument was answered at two levels, so this would check nothing')
    const [severe, mild] = pair.map((r, i) => ({ ...r, id: `form-${i}`, authored: AT }))
    for (const questionnaireResponses of [[severe, mild], [mild, severe]]) {
      const { riskAlerts } = assembleSlice({ ...emptyBuckets(), questionnaireResponses })
      expect(riskAlerts.map(a => a.level)).toEqual([levelOf(pair[0])?.level])
    }
  })
})
