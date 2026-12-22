/**
 * Withdrawn records stay on the chart and lose their say in it. Every case here
 * read as a live record until 2026-12-22.
 */
import { describe, expect, it } from 'vitest'
import { POPULATION_SCENARIOS } from '@spier/demo-population'
import { buildCdsCards } from './cdsHooks/cards'
import { buildCaringContact } from './followUp'
import { caringContactState } from './caringContactSchedule'
import { deriveFromResponse } from './deriveFromResponse'
import { nativeQr } from './observationMappers/__fixtures__/nativeQr'
import { evaluatePathway, type PathwayRecord } from './pathwayEvaluation'
import { chartRiskLevel, deriveRegistryRow } from './registry'
import { isRiskConcept } from './riskConcept'
import { buildEpisode } from './riskEpisode'
import { buildSafetyHandoff } from './handoffs'
import { isRetracted, isStanding } from './standing'
import type { CarePlanResource, ObservationResource, PatientSlice, QuestionnaireResponseResource } from '../types/fhir'

const CSSRS = 'http://thespierproject.org/fhir/Questionnaire/C-SSRS-Screener'
const NOW = new Date('2026-09-21T12:00:00.000Z')
const AT = '2026-09-01T10:00:00.000Z'
const HIGH = { q1: true, q2: true, q3: true, q4: true, q5: true, q6: false }

const evaluate = (record: PathwayRecord) => evaluatePathway(record, { now: NOW })
const withStatus = <T extends object>(r: T, status: string): T => ({ ...r, status })

/** A high-risk C-SSRS, as the app saves it: the form, its result and its tier. */
function assessed(formStatus = 'completed'): PatientSlice & { observations: ObservationResource[] } {
  const resource = {
    ...nativeQr(CSSRS, HIGH),
    id: 'cssrs',
    authored: AT,
    status: 'completed',
  } as unknown as QuestionnaireResponseResource
  return {
    responses: [
      { id: 'cssrs', questionnaireName: 'C-SSRS', completedAt: AT, resource: withStatus(resource, formStatus) },
    ],
    observations: deriveFromResponse(resource)!.observations,
    carePlans: [],
    riskAlerts: [],
  }
}

const plan = (status: string) =>
  ({
    resourceType: 'CarePlan',
    id: 'plan',
    status,
    intent: 'plan',
    meta: { profile: ['http://thespierproject.org/fhir/StructureDefinition/spier-stanley-brown-safety-plan'] },
    created: '2026-09-02T10:00:00.000Z',
    period: { start: '2026-09-02T10:00:00.000Z' },
  }) as unknown as CarePlanResource

it('fixture: the record owes a safety plan at high risk, and a live plan settles it', () => {
  expect(evaluate(assessed())).toMatchObject({ tier: { code: 'high' }, primary: { kind: 'safety-plan' } })
  expect(evaluate({ ...assessed(), carePlans: [plan('active')] }).primary?.kind).not.toBe('safety-plan')
})

describe('a retracted assessment', () => {
  it('entered in error, it says nothing, and neither do the results read from it', () => {
    const result = evaluate(assessed('entered-in-error'))
    expect(result.tier).toBeNull()
    expect(result.primary?.kind).toBe('screen')
    expect(result.screened).toBe(false)
  })

  it('a retracted result is not scored again from the form, nor called "no risk"', () => {
    const base = assessed()
    for (const gone of [() => true, (o: ObservationResource) => !isRiskConcept(o)]) {
      const observations = base.observations.map(o => (gone(o) ? withStatus(o, 'entered-in-error') : o))
      const result = evaluate({ ...base, observations })
      expect(result.tier).toBeNull()
      expect(result.reason).toContain('records no suicide-risk level')
      // The strip beside it must not say the patient was cleared.
      expect(chartRiskLevel(result, [])).toBe('unknown')
    }
  })

  it('…nor when the instrument’s result is all the EHR ever kept', () => {
    const base = assessed()
    // Under ids the server assigned: with the app's own, a re-derived result
    // shares the retracted one's id and is withdrawn by coincidence.
    const observations = base.observations
      .filter(o => !isRiskConcept(o))
      .map((o, i) => ({ ...withStatus(o, 'entered-in-error'), id: `srv-${i}` }))
    expect(observations.length).toBeGreaterThan(0)
    expect(evaluate({ ...base, observations }).tier).toBeNull()
  })

  it('a corrected result replaces the retracted one', () => {
    const base = assessed()
    const wrong = base.observations.map(o => withStatus(o, 'entered-in-error'))
    const right = base.observations.filter(isRiskConcept).map(o => ({
      ...o,
      id: 'corrected',
      derivedFrom: [{ reference: 'QuestionnaireResponse/cssrs' }],
      valueCodeableConcept: {
        coding: [{ system: 'http://thespierproject.org/fhir/CodeSystem/spier-suicide-risk-tier', code: 'low' }],
      },
    })) as unknown as ObservationResource[]
    expect(evaluate({ ...base, observations: [...wrong, ...right] }).tier?.code).toBe('low')
  })

  it('does not live on in the tier cached on the episode it opened', () => {
    const base = assessed('entered-in-error')
    const trigger = base.observations.find(isRiskConcept)!
    const episode = (triggerRef?: string) =>
      buildEpisode({
        id: 'ep', patientId: null, entryReason: 'positive-screen', currentTier: 'high', startDate: AT, triggerRef,
      })
    expect(evaluate({ ...base, episodes: [episode(`Observation/${trigger.id}`)] }).tier).toBeNull()
    // An episode opened on anything else keeps the tier it was given.
    expect(evaluate({ ...base, episodes: [episode()] }).tier?.code).toBe('high')
  })

  it('raises no CDS card about the risk it recorded', () => {
    const cards = (record: PathwayRecord) =>
      buildCdsCards({ record, isToolEnabled: () => true, evaluation: { now: NOW } }).map(c => c.summary)
    expect(cards(assessed()).length).toBeGreaterThan(1)
    expect(cards(assessed('entered-in-error'))).toHaveLength(1)
  })

  it('leaves the caseload row unscreened, with no stage completed and no cadence', () => {
    const patient = { id: 'p', name: 'Test' } as never
    const live = deriveRegistryRow(patient, assessed(), NOW)
    expect(live).toMatchObject({ currentRiskLevel: 'high', lastAssessment: AT })
    expect(live.completedStages.length).toBeGreaterThan(0)
    expect(deriveRegistryRow(patient, assessed('entered-in-error'), NOW)).toMatchObject({
      currentRiskLevel: 'unknown',
      lastAssessment: null,
      completedStages: [],
      lastActivity: null,
    })
  })
})

describe('a safety plan that is not in force', () => {
  it.each(['revoked', 'entered-in-error', 'draft'])('%s, it does not settle the obligation', status => {
    expect(evaluate({ ...assessed(), carePlans: [plan(status)] }).primary?.kind).toBe('safety-plan')
  })
})

describe('caring contacts', () => {
  const handoff = buildSafetyHandoff({ id: 'h', patientId: null, sent: AT, contentCodes: ['current-risk-status'] })
  const contact = (optOut = false) =>
    buildCaringContact({ id: 'c', patientId: null, sent: '2026-09-02T12:00:00.000Z', channel: 'PHONE', optOut })
  const state = (...communications: object[]) =>
    caringContactState({ communications: communications as never }, NOW)

  it('fixture: one contact is counted, and an opt-out ends the series', () => {
    expect(state(handoff, contact())).toMatchObject({ sent: 1 })
    expect(state(handoff, contact(true)).kind).toBe('opted-out')
  })

  it.each(['entered-in-error', 'not-done'])('a %s contact was not sent', status => {
    expect(state(handoff, withStatus(contact(), status))).toMatchObject({ sent: 0 })
  })

  it('a retracted opt-out does not silence the series; one on a contact not made does', () => {
    expect(state(handoff, withStatus(contact(true), 'entered-in-error')).kind).not.toBe('opted-out')
    expect(state(handoff, withStatus(contact(true), 'not-done')).kind).toBe('opted-out')
  })

  it('a retracted handoff started no series', () => {
    expect(state(withStatus(handoff, 'entered-in-error')).kind).toBe('no-transition')
  })
})

describe('the two questions', () => {
  it('a contact not made is believed, and did not happen', () => {
    const c = { resourceType: 'Communication', status: 'not-done' }
    expect([isRetracted(c), isStanding(c)]).toEqual([false, false])
  })

  it('every record in the demo population stands, except the ones written not to', () => {
    const fallen = Object.values(POPULATION_SCENARIOS).flatMap(s =>
      Object.entries(s)
        .filter(([k, v]) => k !== 'riskAlerts' && k !== 'walkthrough' && Array.isArray(v))
        .flatMap(([k, v]) => (v as Array<{ id?: string; resource?: object }>).map(r => (k === 'responses' ? r.resource! : r)))
        .filter(r => !isStanding(r))
        .map(r => (r as { id?: string }).id),
    )
    expect(fallen).toEqual(['p010-referral'])
  })
})
