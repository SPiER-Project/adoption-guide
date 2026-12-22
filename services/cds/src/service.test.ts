import { describe, expect, it } from 'vitest'
import { populationScenariosAsOf } from '@spier/demo-population'
import {
  PATIENT_VIEW_SERVICE,
  SERVICE_ID,
  buildPatientViewResponse,
  type PatientViewOptions,
} from './service'
import type { CdsHookRequest } from './types'

/** The record a host would send for a demo patient, under the published keys. */
function recordOf(patientId: string): Record<string, unknown> {
  const s = populationScenariosAsOf()[patientId]
  return {
    questionnaireResponses: s.responses.map(r => r.resource),
    surveyObservations: s.observations,
    procedureObservations: null,
    carePlans: s.carePlans,
    communications: s.communications ?? null,
    episodes: s.episodes ?? null,
    documentReferences: s.documentReferences ?? null,
    procedures: s.procedures ?? null,
  }
}

/** A response for a call that carried the record; fails the test if refused. */
function respond(req: CdsHookRequest, options?: PatientViewOptions) {
  const result = buildPatientViewResponse(req, options)
  if (!result.ok) throw new Error(`refused: ${result.missing.join(', ')}`)
  return result.response
}

function request(overrides: Partial<CdsHookRequest>): CdsHookRequest {
  return {
    hook: 'patient-view',
    hookInstance: 'test-instance',
    context: { patientId: 'patient-001' },
    prefetch: overrides.prefetch ?? recordOf(overrides.context?.patientId ?? 'patient-001'),
    ...overrides,
  }
}

// A high-risk C-SSRS Screener response (ideation with plan/intent) — the mapper
// should classify this at a level that drives a `critical` card.
const HIGH_RISK_CSSRS: unknown = {
  resourceType: 'QuestionnaireResponse',
  status: 'completed',
  questionnaire: 'http://thespierproject.org/fhir/Questionnaire/C-SSRS-Screener',
  item: [
    { linkId: 'q1', answer: [{ valueBoolean: true }] },
    { linkId: 'q2', answer: [{ valueBoolean: true }] },
    { linkId: 'q3', answer: [{ valueBoolean: true }] },
    { linkId: 'q4', answer: [{ valueBoolean: true }] },
    { linkId: 'q5', answer: [{ valueBoolean: true }] },
    { linkId: 'q6', answer: [{ valueBoolean: true }] },
  ],
}

describe('discovery definition', () => {
  it('asks for the whole record the pathway reads, not just the forms', () => {
    expect(PATIENT_VIEW_SERVICE.hook).toBe('patient-view')
    expect(PATIENT_VIEW_SERVICE.id).toBe(SERVICE_ID)
    expect(PATIENT_VIEW_SERVICE.prefetch).toEqual({
      questionnaireResponses: 'QuestionnaireResponse?patient={{context.patientId}}',
      surveyObservations: 'Observation?patient={{context.patientId}}&category=survey',
      procedureObservations: 'Observation?patient={{context.patientId}}&category=procedure',
      carePlans: 'CarePlan?patient={{context.patientId}}',
      communications: 'Communication?patient={{context.patientId}}',
      episodes: 'EpisodeOfCare?patient={{context.patientId}}',
      documentReferences: 'DocumentReference?patient={{context.patientId}}',
      procedures: 'Procedure?patient={{context.patientId}}',
    })
  })
})

describe('a whole record', () => {
  it('returns valid cards', () => {
    const { cards } = respond(request({ context: { patientId: 'patient-001' } }))
    expect(cards.length).toBeGreaterThan(0)
    // Every card must satisfy the CDS Hooks required fields.
    for (const card of cards) {
      expect(typeof card.summary).toBe('string')
      expect(card.summary.length).toBeLessThanOrEqual(140)
      expect(['info', 'warning', 'critical']).toContain(card.indicator)
      expect(card.source.label).toBeTruthy()
    }
  })

  it('no longer recommends the measure dashboard, or any other product default', () => {
    // ⚠️ **This assertion is the inverse of the one it replaces**, and the
    // inversion is the point. patient-010 is a resolved episode whose furthest
    // stage is `measure-and-share`, and this service used to hand a clinician
    // "Open measure dashboard" as their next step — because the old builder led
    // with the active stage's lead tool and, at that stage, the lead is a
    // PRODUCT DEFAULT the published pathway never names. Decision §7.2 of the
    // clinical-app audit settles that defaults may be OFFERED and never
    // RECOMMENDED, so the dashboard is not a card any more.
    const { cards } = respond(request({ context: { patientId: 'patient-010' } }))
    const urls = cards.flatMap((c) => (c.links ?? []).map((l) => l.url))
    expect(urls.some((u) => u.includes('/population/measures'))).toBe(false)
    // …and she is still told something, from the protocol itself.
    expect(cards.length).toBeGreaterThan(0)
    expect(cards.filter((c) => c.extension?.['spier-primary'] === true)).toHaveLength(1)
  })
})

describe('a call that did not send the record', () => {
  const ask = (prefetch: Record<string, unknown> | undefined, patientId = 'patient-001') =>
    buildPatientViewResponse({ hook: 'patient-view', hookInstance: 'x', context: { patientId }, prefetch })
  const NONE = { questionnaireResponses: null, surveyObservations: null }

  it('is refused, even when the id is a demo patient’s', () => {
    // It used to be answered with that demo patient's cards.
    expect(ask(undefined)).toEqual({ ok: false, missing: ['questionnaireResponses', 'surveyObservations'] })
  })

  it('is refused when one of the two core reads is missing or failed', () => {
    expect(ask({ questionnaireResponses: null })).toEqual({ ok: false, missing: ['surveyObservations'] })
    expect(ask({ ...NONE, surveyObservations: { resourceType: 'OperationOutcome', issue: [] } }))
      .toEqual({ ok: false, missing: ['surveyObservations'] })
  })

  it.each([
    ['null', NONE],
    ['empty Bundles', {
      questionnaireResponses: { resourceType: 'Bundle', type: 'searchset', total: 0 },
      surveyObservations: { resourceType: 'Bundle', type: 'searchset', total: 0, entry: [] },
    }],
  ])('is not confused with a patient who has nothing on file (%s): screen them', (_, prefetch) => {
    for (const patientId of ['patient-001', 'ehr-patient']) {
      const result = ask(prefetch, patientId)
      const cards = result.ok ? result.response.cards : []
      expect(cards.filter(c => c.extension?.['spier-primary'] === true)).toHaveLength(1)
      expect(cards.some(c => c.indicator === 'critical')).toBe(false)
    }
  })
})

describe('a call that left out part of the record', () => {
  const withoutKeys = (patientId: string, ...keys: string[]) =>
    respond(request({
      context: { patientId },
      prefetch: Object.fromEntries(Object.entries(recordOf(patientId)).filter(([k]) => !keys.includes(k))),
    })).cards

  it('says a safety plan may already exist when the plans were not sent', () => {
    // patient-001 has a safety plan on file, so the whole record owes none.
    const plan = (cards: ReturnType<typeof withoutKeys>) => cards.find(c => /safety plan/i.test(c.summary))
    expect(plan(withoutKeys('patient-001'))).toBeUndefined()
    expect(plan(withoutKeys('patient-001', 'carePlans'))?.detail).toContain(
      'Safety plans could not be read from the EHR, so this may already be done.',
    )
  })

  it('never answers a partial record with silence, which reads as "nothing is due"', () => {
    // patient-012 screened negative: with the whole record, no card at all.
    expect(withoutKeys('patient-012')).toEqual([])
    const cards = withoutKeys('patient-012', 'communications')
    expect(cards.map(c => [c.indicator, c.extension?.['spier-card-id']])).toEqual([['info', 'cds-unread-records']])
    expect(cards[0].detail).toContain('Contact and handoff records could not be read')
  })
})

describe('forms without their results', () => {
  it('derives a critical card from a high-risk screener bundle', () => {
    const { cards } = respond(
      request({
        context: { patientId: 'ehr-patient' },
        prefetch: {
          surveyObservations: null,
          questionnaireResponses: {
            resourceType: 'Bundle',
            type: 'searchset',
            entry: [{ resource: HIGH_RISK_CSSRS }],
          },
        },
      }),
    )
    expect(cards.length).toBeGreaterThan(0)
    expect(cards.some((c) => c.indicator === 'critical')).toBe(true)
    // Exactly one primary, and it is an act rather than a stage name.
    expect(cards.filter((c) => c.extension?.['spier-primary'] === true)).toHaveLength(1)
    // The only card with nothing to launch is the standing "ask at every
    // contact" obligation and the problem-list prompt — never a recommendation
    // whose tool the service quietly turned off.
    for (const card of cards) {
      if (card.extension?.['spier-narrative-only']) {
        expect(card.links ?? []).toHaveLength(0)
      }
    }
  })

  // A foreign EHR's PHQ-9 QR: NOT under a SPiER canonical, foreign linkIds, but
  // standard LOINC per-item codes. Tier-2 recognition (the default policy here)
  // should still surface a card. q9 = 3 (LA6571-9) drives a suicide-risk alert.
  const FOREIGN_PHQ9: unknown = {
    resourceType: 'QuestionnaireResponse',
    status: 'completed',
    questionnaire: 'http://epic.example.org/Questionnaire/phq9-internal',
    item: [
      ['44250-9', 'LA6570-1'], ['44255-8', 'LA6570-1'], ['44259-0', 'LA6569-3'],
      ['44254-1', 'LA6569-3'], ['44251-7', 'LA6568-5'], ['44258-2', 'LA6568-5'],
      ['44252-5', 'LA6568-5'], ['44253-3', 'LA6568-5'], ['44260-8', 'LA6571-9'],
    ].map(([code, answer], i) => ({
      linkId: `EPIC-${i + 1}`,
      code: [{ system: 'http://loinc.org', code }],
      answer: [{ valueCoding: { system: 'http://loinc.org', code: answer } }],
    })),
  }

  it('recognizes a foreign-canonical PHQ-9 via LOINC item codes (Tier 2) and emits a card', () => {
    const { cards } = respond(
      request({
        context: { patientId: 'ehr-patient' },
        prefetch: {
          surveyObservations: null,
          questionnaireResponses: {
            resourceType: 'Bundle',
            type: 'searchset',
            entry: [{ resource: FOREIGN_PHQ9 }],
          },
        },
      }),
    )
    expect(cards.length).toBeGreaterThan(0)
    expect(cards.some((c) => c.indicator === 'critical' || c.indicator === 'warning')).toBe(true)
  })
})

describe('problem-list guidance card (pathway Phase 5)', () => {
  const PROBLEM_LIST_CARD_ID = 'cds-problem-list-guidance'

  const guidanceCard = (patientId: string) =>
    respond(request({ context: { patientId } })).cards.find(
      (c) => c.extension?.['spier-card-id'] === PROBLEM_LIST_CARD_ID,
    )

  it('surfaces guidance for a patient whose risk status is documented at a positive tier', () => {
    // patient-009 carries a 93374-7 Observation valued `high` on the harmonized
    // tier system (p009-risk-status).
    const card = guidanceCard('patient-009')
    expect(card).toBeDefined()
    expect(card!.indicator).toBe('warning')
    expect(card!.source.url).toBe(
      'http://thespierproject.org/fhir/PlanDefinition/SPiERSuicideSaferCarePathway',
    )
    // The SNOMED CT concepts reach the host as DATA — the pathway's unmarked
    // note, ids and value set — and as words in `detail`, which it shows a clinician.
    expect(card!.detail).toContain('Suicidal thoughts')
    expect(card!.detail).not.toContain('6471006')
    expect(
      card!.extension?.['spier-implementer-notes']?.some(
        n => n.display?.includes('6471006') && n.resource?.endsWith('/spier-suicide-related-problem-vs'),
      ),
    ).toBe(true)
    expect(card!.extension?.['spier-risk-concept']?.code.code).toBe('93374-7')
    expect(card!.detail).toContain('R45.851')
    // The diagram's wrong ICD-10 code. No gate checks ICD-10 literals, so the
    // assertion is the control — see docs/reference/suicide-safer-care-pathway-spec.md
    // §"ICD-10 correction (Phase 1d)".
    expect(card!.detail).not.toContain('Z91.82')
  })

  it('never offers to write the Condition', () => {
    // Decision 5 of docs/plans/suicide-safer-care-pathway.md, asserted on the
    // wire response a host EHR actually receives.
    const card = guidanceCard('patient-009')!
    expect(card.suggestions).toBeUndefined()
    expect(card.selectionBehavior).toBeUndefined()
    expect(card.links).toBeUndefined()
  })

  it('surfaces guidance off a tier SPiER derived through a crosswalk', () => {
    // Decided 2026-10-06: the card fires on ANY harmonized tier. patient-001's
    // results are ASQ- and CAMS-native; the concept Observations derived from
    // them through the published ConceptMaps put her at moderate risk.
    expect(guidanceCard('patient-001')?.indicator).toBe('warning')
  })

  it('stays silent with no tier on record, and for a negative screen', () => {
    // patient-002 has nothing on file; patient-012's ASQ was negative, which
    // derives the no-risk tier — and a screen that found nothing never prompts a
    // problem-list entry.
    expect(guidanceCard('patient-002')).toBeUndefined()
    expect(guidanceCard('patient-012')).toBeUndefined()
  })
})

describe('SMART launch links (panel step 5)', () => {
  const LAUNCH = 'https://spier-adoption-guide.example/'

  /** Every link on every card, flattened. */
  function linksOf(cards: Array<{ links?: Array<{ type: string; url: string; appContext?: string }> }>) {
    return cards.flatMap(c => c.links ?? [])
  }

  it('emits deep links when no launch URL is supplied', () => {
    // The default has to stay `absolute`: a caller that does not know its own
    // public URL must still get cards a human can follow.
    const { cards } = respond(request({}))
    const links = linksOf(cards)
    expect(links.length).toBeGreaterThan(0)
    expect(links.every(l => l.type === 'absolute')).toBe(true)
  })

  it('emits SMART launches when one is', () => {
    const { cards } = respond(request({}), { smartLaunchUrl: LAUNCH })
    const links = linksOf(cards)
    expect(links.length).toBeGreaterThan(0)
    for (const link of links) {
      expect(link.type).toBe('smart')
      expect(link.url).toBe(LAUNCH)
      expect(typeof link.appContext).toBe('string')
      expect(JSON.parse(link.appContext!).intent).toMatch(/^open-/)
    }
  })

  it('emits them for a form without its results too', () => {
    const { cards } = respond(
      request({ prefetch: { questionnaireResponses: HIGH_RISK_CSSRS, surveyObservations: null } }),
      { smartLaunchUrl: LAUNCH },
    )
    const links = linksOf(cards)
    expect(links.length).toBeGreaterThan(0)
    expect(links.every(l => l.type === 'smart')).toBe(true)
  })

  it('is ignored when the launch URL is an empty string', () => {
    // A misconfigured env var reaching the builder as '' must not produce SMART
    // links pointing at nothing — that would be a card whose button silently
    // launches the current page.
    const { cards } = respond(request({}), { smartLaunchUrl: '' })
    expect(linksOf(cards).every(l => l.type === 'absolute')).toBe(true)
  })
})
