import { describe, it, expect } from 'vitest'
import {
  STANLEY_BROWN_ATTRIBUTION,
  STANLEY_BROWN_FIELD_LABELS,
  STANLEY_BROWN_STEP_TITLES,
  generateCarePlan,
} from '@spier/core/lib/carePlanMappers/stanleyBrown'
import { stanleyBrownQuestionnaire } from '@spier/core/data/questionnaires'
import type { QuestionnaireItem, QuestionnaireResponseItem, QuestionnaireResponseResource } from '@spier/core/types/fhir'

/** One occurrence of a repeating entry group: its filled fields nested under it, as formbox emits. */
function entry(group: string, fields: Record<string, string>): QuestionnaireResponseItem {
  return {
    linkId: group,
    item: Object.entries(fields).filter(([, v]) => v).map(([linkId, valueString]) => ({ linkId, answer: [{ valueString }] })),
  }
}

function step(linkId: string, ...entries: QuestionnaireResponseItem[]): QuestionnaireResponseItem {
  return { linkId, item: entries }
}

function response(...steps: QuestionnaireResponseItem[]): QuestionnaireResponseResource {
  return {
    resourceType: 'QuestionnaireResponse',
    status: 'completed',
    questionnaire: 'http://thespierproject.org/fhir/Questionnaire/StanleyBrownSafetyPlan|2.0.0',
    item: steps,
  }
}

function fullSafetyPlan(): QuestionnaireResponseResource {
  return response(
    step('step-1-warning-signs',
      entry('1-warning-sign', { '1-warning-sign-text': 'Racing thoughts' }),
      entry('1-warning-sign', { '1-warning-sign-text': 'Isolating' }),
      // An untouched row the filler opened with — not an entry.
      { linkId: '1-warning-sign' },
    ),
    step('step-2-internal-coping', entry('2-coping-strategy', { '2-coping-strategy-text': 'Go for a walk' })),
    step('step-3-social-distraction',
      entry('3-person', { '3-person-name': 'Sister Jane', '3-person-contact': '555-0111' }),
      entry('3-place', { '3-place-name': 'Local gym', '3-place-address': '' }),
    ),
    step('step-4-crisis-support',
      entry('4-person', { '4-person-name': 'Best friend', '4-person-contact': '555-0100' }),
      entry('4-person', { '4-person-name': 'Best friend', '4-person-contact': '555-0100' }),
    ),
    step('step-5-professionals',
      entry('5-professional', { '5-professional-name': 'Dr. Lee', '5-professional-phone': '555-0122', '5-professional-emergency-contact': '555-0123' }),
      entry('5-emergency-department', { '5-emergency-department-name': 'General Hospital ED', '5-emergency-department-address': '1 Main St', '5-emergency-department-phone': '555-0133' }),
      entry('5-crisis-line', { '5-crisis-line-phone': '988' }),
    ),
    step('step-6-lethal-means', entry('6-safety-step', { '6-safety-step-text': 'Store medications with a friend' })),
  )
}

/** Every item in the published Questionnaire, by linkId. */
function itemsByLinkId(items: QuestionnaireItem[] = [], out = new Map<string, QuestionnaireItem>()) {
  for (const item of items) {
    out.set(item.linkId, item)
    itemsByLinkId(item.item, out)
  }
  return out
}
const questionnaire = stanleyBrownQuestionnaire as typeof stanleyBrownQuestionnaire & { copyright?: string; item: QuestionnaireItem[] }
const ITEMS = itemsByLinkId(questionnaire.item)

describe('generateCarePlan (Stanley-Brown)', () => {
  it('produces a six-activity plan in the form\'s order, under the form\'s step headings', () => {
    const { resource, activities, isEmpty } = generateCarePlan(fullSafetyPlan())
    expect(isEmpty).toBe(false)
    expect(activities.map(a => a.sectionCode?.code)).toEqual([
      'warning-signs', 'internal-coping', 'social-distraction', 'crisis-support', 'professional-support', 'lethal-means-safety',
    ])
    expect(activities.map(a => a.stepTitle)).toEqual([...STANLEY_BROWN_STEP_TITLES])

    const meta = resource.meta as { profile?: string[] }
    expect(meta.profile).toContain('http://thespierproject.org/fhir/StructureDefinition/spier-stanley-brown-safety-plan')
    const category = resource.category as Array<{ coding?: Array<{ system?: string; code?: string }> }>
    expect(category[0].coding?.[0]?.code).toBe('735324008')
    expect(category.some(c => c.coding?.[0]?.system === 'http://loinc.org' && c.coding?.[0]?.code === '87626-8')).toBe(true)
  })

  it('carries the authors\' attribution on the plan itself', () => {
    const { resource } = generateCarePlan(fullSafetyPlan())
    expect(resource.title).toBe('Stanley-Brown Safety Plan')
    expect(resource.description).toBe(STANLEY_BROWN_ATTRIBUTION)
  })

  it('writes each entry on its own numbered line, labelled as the form labels it', () => {
    const { activities } = generateCarePlan(fullSafetyPlan())
    const [s1, s2, s3, s4, s5, s6] = activities.map(a => a.description)
    expect(s1).toBe('1. Racing thoughts\n2. Isolating')
    expect(s2).toBe('1. Go for a walk')
    // Places are numbered after people, straight through the step; a blank field is left out.
    expect(s3).toBe('1. Name: Sister Jane; Contact: 555-0111\n2. Place: Local gym')
    // Two identical entries stay two entries.
    expect(s4).toBe('1. Name: Best friend; Contact: 555-0100\n2. Name: Best friend; Contact: 555-0100')
    expect(s5).toBe([
      '1. Professional/Services Name: Dr. Lee; Phone: 555-0122; Emergency Contact: 555-0123',
      '2. Emergency Department: General Hospital ED; Emergency Department Address: 1 Main St; Emergency Department Phone: 555-0133',
      '3. Crisis Line Phone (e.g. 988): 988',
    ].join('\n'))
    expect(s6).toBe('1. Store medications with a friend')
  })

  it('an empty response — even one holding the filler\'s untouched rows — is an empty plan', () => {
    const untouched = response(
      step('step-1-warning-signs', { linkId: '1-warning-sign' }, { linkId: '1-warning-sign' }, { linkId: '1-warning-sign' }),
      step('step-3-social-distraction', { linkId: '3-person' }, { linkId: '3-place' }),
    )
    const { activities, isEmpty } = generateCarePlan(untouched)
    expect(isEmpty).toBe(true)
    expect(activities).toHaveLength(6)
    expect(activities[0].description).toBe('No warning signs provided.')
  })
})

describe('the plan says what the published form says', () => {
  it('every field label is its Questionnaire item\'s text', () => {
    for (const [linkId, label] of Object.entries(STANLEY_BROWN_FIELD_LABELS)) {
      expect(ITEMS.get(linkId)?.text, linkId).toBe(label)
    }
  })

  it('every step heading is its Questionnaire group\'s text, less the trailing colon', () => {
    const steps = questionnaire.item.filter(i => i.type === 'group')
    expect(steps.map(s => s.text?.replace(/:$/, ''))).toEqual([...STANLEY_BROWN_STEP_TITLES])
  })

  it('the attribution is the Questionnaire\'s copyright, and its closing display item', () => {
    expect(questionnaire.copyright).toBe(STANLEY_BROWN_ATTRIBUTION)
    const last = questionnaire.item.at(-1)!
    expect(last.type).toBe('display')
    expect(last.text).toBe(STANLEY_BROWN_ATTRIBUTION)
  })

  it('nothing on the form is pre-filled', () => {
    for (const item of ITEMS.values()) {
      expect(item.initial, item.linkId).toBeUndefined()
      expect(JSON.stringify(item.extension ?? []), item.linkId).not.toMatch(/initialExpression|calculatedExpression/)
    }
  })
})
