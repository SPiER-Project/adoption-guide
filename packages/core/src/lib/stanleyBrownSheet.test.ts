import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { stanleyBrownQuestionnaire } from '@spier/core/data/questionnaires'
import { initialRepeats } from '@spier/core/lib/initialRepeats'
import { STANLEY_BROWN_SHEET, stanleyBrownSheet } from '@spier/core/lib/stanleyBrownSheet'
import type { QuestionnaireResponseResource } from '@spier/core/types/fhir'

const steps = (stanleyBrownQuestionnaire.item ?? []).filter(i => i.type === 'group')

describe('the printed sheet is the published form', () => {
  it('has the Questionnaire\'s steps, entry groups, fields and printed rows, in order', () => {
    expect(STANLEY_BROWN_SHEET).toHaveLength(steps.length)
    STANLEY_BROWN_SHEET.forEach((groups, i) => {
      const declared = steps[i].item ?? []
      expect(groups.map(g => g.group), steps[i].linkId).toEqual(declared.map(g => g.linkId))
      groups.forEach((g, j) => {
        expect(g.fields, g.group).toEqual((declared[j].item ?? []).map(f => f.linkId))
        expect(g.rows, g.group).toBe(initialRepeats(declared[j]))
      })
    })
  })

  it('a blank sheet prints the paper form\'s numbered lines and nothing else', () => {
    const sheet = stanleyBrownSheet()
    expect(sheet.map(s => s.heading)).toEqual(steps.map(s => s.text))
    // 3 warning signs, 3 coping strategies, 2 people + 2 places, 3 people,
    // 2 professionals + 1 emergency department + 1 crisis line, 2 safety steps.
    expect(sheet.map(s => s.lines.length)).toEqual([3, 3, 4, 3, 4, 2])
    expect(sheet.flatMap(s => s.lines).every(l => l.fields.every(f => f.value === ''))).toBe(true)
    expect(sheet[2].lines.map(l => `${l.number}. ${l.fields[0].label}`)).toEqual(['1. Name:', '2. Name:', '3. Place:', '4. Place:'])
  })

  it('prints what was written, and a line for every entry beyond the form\'s', () => {
    const qr = JSON.parse(
      readFileSync('scripts/fixtures/stanley-brown/questionnaireresponse-conformant.json', 'utf8'),
    ) as QuestionnaireResponseResource
    const sheet = stanleyBrownSheet(qr)
    expect(sheet[0].lines.map(l => l.fields[0].value)).toEqual(['Sleep disruption', 'Isolation from friends', 'Thoughts of being a burden'])
    expect(sheet[2].lines.map(l => l.fields.map(f => f.value))).toEqual([
      ['Brother', '555-0102'], ['Neighbour Sam', ''],
      ['Coffee shop on 2nd Ave', '2nd Ave and Main St'], ['Public library', ''],
    ])
    // One professional written, two printed; the rest of step 5 follows on.
    expect(sheet[4].lines.map(l => `${l.number}:${l.layout}:${l.fields[0].value}`)).toEqual([
      '1:professional:Dr. Chen', '2:professional:', '3:stacked:Memorial ED', '4:short:988',
    ])

    const extra = structuredClone(qr)
    const step1 = extra.item![0]
    step1.item = [...step1.item!, { linkId: '1-warning-sign', item: [{ linkId: '1-warning-sign-text', answer: [{ valueString: 'Not eating' }] }] }]
    expect(stanleyBrownSheet(extra)[0].lines.map(l => l.number)).toEqual([1, 2, 3, 4])
  })
})
