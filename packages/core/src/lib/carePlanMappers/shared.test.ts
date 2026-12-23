import { describe, it, expect } from 'vitest'
import {
  extractAnswers,
  extractAnswer,
  extractPairs,
  makeSuicidePreventionCarePlan,
} from '@spier/core/lib/carePlanMappers/shared'
import type { QuestionnaireResponseItem, QuestionnaireResponseResource } from '@spier/core/types/fhir'

// These extraction helpers power all three CarePlan mappers (stanleyBrown,
// camsStabilization, camsTherapeutic). The per-tool tests cover the common
// cases; this file pins the recursion/edge behavior directly so a change to
// the walking logic can't silently alter every mapper's output at once.

describe('extractAnswers (collect every valueString for a linkId)', () => {
  it('collects all valueString answers under a linkId', () => {
    const items: QuestionnaireResponseItem[] = [
      { linkId: 'list', answer: [{ valueString: 'a' }, { valueString: 'b' }] },
    ]
    expect(extractAnswers(items, 'list')).toEqual(['a', 'b'])
  })

  it('walks nested item and answer.item arrays', () => {
    const items: QuestionnaireResponseItem[] = [
      {
        linkId: 'group',
        item: [{ linkId: 'list', answer: [{ valueString: 'nested' }] }],
      },
      {
        linkId: 'list',
        answer: [{ valueString: 'top', item: [{ linkId: 'list', answer: [{ valueString: 'in-answer' }] }] }],
      },
    ]
    expect(extractAnswers(items, 'list')).toEqual(['nested', 'top', 'in-answer'])
  })

  it('drops empty/falsy strings', () => {
    const items: QuestionnaireResponseItem[] = [
      { linkId: 'list', answer: [{ valueString: 'kept' }, { valueString: '' }] },
    ]
    expect(extractAnswers(items, 'list')).toEqual(['kept'])
  })

  it('returns [] when the linkId is absent', () => {
    expect(extractAnswers([{ linkId: 'other' }], 'list')).toEqual([])
  })
})

describe('extractAnswer (single value for a linkId)', () => {
  it('returns the first valueString', () => {
    expect(extractAnswer([{ linkId: 'x', answer: [{ valueString: 'hello' }] }], 'x')).toBe('hello')
  })

  it('falls back to valueText when valueString is absent', () => {
    expect(extractAnswer([{ linkId: 'x', answer: [{ valueText: 'from-text' }] }], 'x')).toBe('from-text')
  })

  it('recurses into nested items', () => {
    const items: QuestionnaireResponseItem[] = [
      { linkId: 'group', item: [{ linkId: 'x', answer: [{ valueString: 'deep' }] }] },
    ]
    expect(extractAnswer(items, 'x')).toBe('deep')
  })

  it('returns "" when the linkId is absent or has no answer', () => {
    expect(extractAnswer([{ linkId: 'other' }], 'x')).toBe('')
    expect(extractAnswer([{ linkId: 'x' }], 'x')).toBe('')
  })
})

describe('extractPairs (fieldA/fieldB under a repeating group)', () => {
  function group(pairs: Array<[string, string]>): QuestionnaireResponseItem {
    return {
      linkId: 'g',
      answer: pairs.map(([a, b]) => ({
        item: [
          ...(a ? [{ linkId: 'fa', answer: [{ valueString: a }] }] : []),
          ...(b ? [{ linkId: 'fb', answer: [{ valueString: b }] }] : []),
        ],
      })),
    }
  }

  it('extracts complete pairs', () => {
    expect(extractPairs([group([['barrier', 'solution']])], 'g', 'fa', 'fb')).toEqual([
      { a: 'barrier', b: 'solution' },
    ])
  })

  it('keeps a pair when only fieldA is present (b defaults to "")', () => {
    expect(extractPairs([group([['barrier', '']])], 'g', 'fa', 'fb')).toEqual([{ a: 'barrier', b: '' }])
  })

  it('keeps a pair when only fieldB is present (a defaults to "")', () => {
    expect(extractPairs([group([['', 'solution']])], 'g', 'fa', 'fb')).toEqual([{ a: '', b: 'solution' }])
  })

  it('skips an answer where neither field is present', () => {
    const emptyGroup: QuestionnaireResponseItem = { linkId: 'g', answer: [{ item: [] }] }
    expect(extractPairs([emptyGroup], 'g', 'fa', 'fb')).toEqual([])
  })

  it('returns [] when the group linkId is absent', () => {
    expect(extractPairs([{ linkId: 'other' }], 'g', 'fa', 'fb')).toEqual([])
  })
})

describe('makeSuicidePreventionCarePlan (shell factory)', () => {
  const response = {
    resourceType: 'QuestionnaireResponse',
    id: 'qr-sb',
    status: 'completed',
    subject: { reference: 'Patient/patient-011' },
  } as QuestionnaireResponseResource
  const profileUrl = 'http://thespierproject.org/fhir/StructureDefinition/spier-stanley-brown-safety-plan' as const

  function build(hasAnyData: boolean) {
    return makeSuicidePreventionCarePlan({
      response,
      idSuffix: 'cp-1',
      profileUrl,
      noteText: 'Keep a copy.',
      hasAnyData,
      activities: [
        { stepTitle: 'Coded Step', sectionCode: { system: 'http://thespierproject.org/fhir/CodeSystem/safety-plan-section', code: 'lethal-means-safety' }, description: 'coded desc' },
        { stepTitle: 'Text-only Step', description: 'text desc' },
      ],
    })
  }

  it('stamps the FHIR CarePlan shell with profile and suicide-prevention category', () => {
    const { resource } = build(true)
    expect(resource.resourceType).toBe('CarePlan')
    expect(resource.id).toBe('qr-sb-cp-1')
    // The response's patient — never the `Patient/demo-patient` placeholder.
    expect((resource as { subject?: unknown }).subject).toEqual({ reference: 'Patient/patient-011' })
    expect(resource.status).toBe('active')
    expect(resource.intent).toBe('plan')
    expect((resource.meta as { profile?: string[] }).profile).toContain(profileUrl)
    const category = resource.category as Array<{ coding?: Array<{ system?: string; code?: string }> }>
    expect(category[0].coding?.[0]?.system).toBe('http://snomed.info/sct')
    expect(category[0].coding?.[0]?.code).toBe('735324008')
    expect((resource.note as Array<{ text?: string }> | undefined)?.[0]?.text).toBe('Keep a copy.')
    // No extraCategories passed → the SNOMED plan code plus the #271 domain
    // category, which every CarePlan profile requires. The runtime omitted it
    // until #302's validator gate caught it.
    expect(category).toHaveLength(2)
    expect(category[1].coding?.[0]).toMatchObject({
      system: 'http://thespierproject.org/fhir/CodeSystem/spier-concept-domain',
      code: 'suicide-risk',
    })
  })

  it('appends extraCategories after the SNOMED plan code', () => {
    const { resource } = makeSuicidePreventionCarePlan({
      response,
      idSuffix: 'cp-2',
      profileUrl,
      hasAnyData: true,
      activities: [{ stepTitle: 'Text-only Step', description: 'text desc' }],
      extraCategories: [{ system: 'http://loinc.org', code: '87626-8', display: 'Suicide prevention note' }],
    })
    const category = resource.category as Array<{ coding?: Array<{ system?: string; code?: string; display?: string }> }>
    // No noteText passed, so the plan carries no note at all.
    expect(resource).not.toHaveProperty('note')
    // SNOMED plan code, the extra category, then the #271 domain category last.
    expect(category).toHaveLength(3)
    expect(category[0].coding?.[0]?.code).toBe('735324008')
    expect(category[1].coding?.[0]).toEqual({
      system: 'http://loinc.org',
      code: '87626-8',
      display: 'Suicide prevention note',
    })
    expect(category[2].coding?.[0]?.code).toBe('suicide-risk')
  })

  it('maps a sectionCode activity to detail.code.coding and a text-only activity to detail.code.text', () => {
    const { resource } = build(true)
    const activity = resource.activity as Array<{
      detail?: { code?: { coding?: Array<{ system?: string; code?: string }>; text?: string }; description?: string; status?: string }
    }>
    // Coded activity → section coding + text label
    expect(activity[0].detail?.code?.coding?.[0]?.system).toBe('http://thespierproject.org/fhir/CodeSystem/safety-plan-section')
    expect(activity[0].detail?.code?.coding?.[0]?.code).toBe('lethal-means-safety')
    expect(activity[0].detail?.code?.text).toBe('Coded Step')
    expect(activity[0].detail?.description).toBe('coded desc')
    expect(activity[0].detail?.status).toBe('in-progress')
    // Text-only activity → no coding, just text
    expect(activity[1].detail?.code?.coding).toBeUndefined()
    expect(activity[1].detail?.code?.text).toBe('Text-only Step')
  })

  it('echoes the input activities and derives isEmpty from hasAnyData', () => {
    expect(build(true).isEmpty).toBe(false)
    expect(build(false).isEmpty).toBe(true)
    expect(build(true).activities).toHaveLength(2)
  })
})
