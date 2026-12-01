import type { QuestionnaireResponseResource } from '../types/fhir'
import { extractEntries } from './carePlanMappers/shared'
import { STANLEY_BROWN_FIELD_LABELS, STANLEY_BROWN_STEP_TITLES } from './carePlanMappers/stanleyBrown'

/**
 * How a numbered line sits on the printed form:
 *
 *   `single`        one rule across the page (a warning sign).
 *   `pair`          two labelled rules side by side (Name / Contact).
 *   `professional`  name and phone side by side, emergency contact beneath.
 *   `stacked`       each labelled rule on its own row (the emergency department).
 *   `short`         one labelled rule, part-width (the crisis line).
 */
export type SheetLayout = 'single' | 'pair' | 'professional' | 'stacked' | 'short'

export interface SheetField {
  /** The label the form prints beside the rule, or '' where it prints none. */
  label: string
  /** What was written on the rule; '' leaves it blank. */
  value: string
}

export interface SheetLine {
  /** Numbered straight through the step, as the form numbers it. */
  number: number
  layout: SheetLayout
  fields: SheetField[]
}

export interface SheetStep {
  /** The step heading exactly as the form prints it, colon included. */
  heading: string
  lines: SheetLine[]
}

interface SheetGroup {
  group: string
  fields: readonly string[]
  /** The numbered lines the form prints for this group — the Questionnaire's initial repeats. */
  rows: number
  layout: SheetLayout
}

/**
 * The form's six steps, each as the groups of numbered lines it prints, in
 * order. `stanleyBrownSheet.test.ts` holds every group, field and row count
 * equal to the published Questionnaire, so the sheet cannot drift from the form
 * the clinician filled in.
 */
export const STANLEY_BROWN_SHEET: readonly (readonly SheetGroup[])[] = [
  [{ group: '1-warning-sign', fields: ['1-warning-sign-text'], rows: 3, layout: 'single' }],
  [{ group: '2-coping-strategy', fields: ['2-coping-strategy-text'], rows: 3, layout: 'single' }],
  [
    { group: '3-person', fields: ['3-person-name', '3-person-contact'], rows: 2, layout: 'pair' },
    { group: '3-place', fields: ['3-place-name', '3-place-address'], rows: 2, layout: 'pair' },
  ],
  [{ group: '4-person', fields: ['4-person-name', '4-person-contact'], rows: 3, layout: 'pair' }],
  [
    { group: '5-professional', fields: ['5-professional-name', '5-professional-phone', '5-professional-emergency-contact'], rows: 2, layout: 'professional' },
    { group: '5-emergency-department', fields: ['5-emergency-department-name', '5-emergency-department-address', '5-emergency-department-phone'], rows: 1, layout: 'stacked' },
    { group: '5-crisis-line', fields: ['5-crisis-line-phone'], rows: 1, layout: 'short' },
  ],
  [{ group: '6-safety-step', fields: ['6-safety-step-text'], rows: 2, layout: 'single' }],
]

/**
 * A Stanley-Brown Safety Plan laid out as the printed form lays it out: the six
 * steps in order, under the form's headings, every line numbered and labelled
 * as the form prints it.
 *
 * Each group prints at least the lines the form prints, blank where nothing was
 * written, and one more line for every entry beyond them — so a blank form
 * prints as the paper one does, and a clinician who added a fourth warning sign
 * sees four lines. With no response it is the blank form.
 *
 * Pure and React-free; the print view in `packages/tool-views` renders it.
 */
export function stanleyBrownSheet(response?: QuestionnaireResponseResource | null): SheetStep[] {
  const items = response?.item ?? []
  return STANLEY_BROWN_SHEET.map((groups, i) => {
    const lines: SheetLine[] = []
    for (const { group, fields, rows, layout } of groups) {
      const entries = extractEntries(items, group, fields)
      const count = Math.max(rows, entries.length)
      for (let row = 0; row < count; row += 1) {
        const entry = entries[row]
        lines.push({
          number: lines.length + 1,
          layout,
          fields: fields.map(id => ({ label: STANLEY_BROWN_FIELD_LABELS[id] ?? '', value: entry?.[id] ?? '' })),
        })
      }
    }
    return { heading: `${STANLEY_BROWN_STEP_TITLES[i]}:`, lines }
  })
}
