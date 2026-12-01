import type { QuestionnaireItem, QuestionnaireResource, QuestionnaireResponseItem, QuestionnaireResponseResource } from '../types/fhir'

/**
 * The SPiER extension that says how many empty occurrences of a repeating
 * group a filler shows before the clinician adds any — the "1. 2. 3." a paper
 * form prints. Defined in `ig/input/fsh/questionnaire-initial-repeats.fsh`.
 */
export const INITIAL_REPEATS_URL = 'http://thespierproject.org/fhir/StructureDefinition/questionnaire-initial-repeats'

/** The declared initial occurrence count on an item, or 0 if it declares none. */
export function initialRepeats(item: QuestionnaireItem): number {
  const ext = Array.isArray(item.extension) ? (item.extension as { url?: string; valueInteger?: unknown }[]) : []
  const value = ext.find(e => e.url === INITIAL_REPEATS_URL)?.valueInteger
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0
}

function seedItems(items: QuestionnaireItem[] | undefined): QuestionnaireResponseItem[] {
  const out: QuestionnaireResponseItem[] = []
  for (const item of items ?? []) {
    if (item.type !== 'group') continue
    const count = item.repeats === true ? initialRepeats(item) : 0
    if (count > 0) {
      for (let i = 0; i < count; i += 1) out.push({ linkId: item.linkId })
      continue
    }
    const children = seedItems(item.item)
    if (children.length > 0) out.push({ linkId: item.linkId, item: children })
  }
  return out
}

/**
 * A starting response that opens each repeating group with its declared number
 * of EMPTY occurrences, or `undefined` when the Questionnaire declares none.
 *
 * ⚠️ **Why not `questionnaire-minOccurs`.** It is the standard extension, and
 * `@formbox/renderer` does open that many rows for it — but minOccurs is a
 * validation rule, not a layout hint: the form then refuses to submit until
 * every row is filled, in formbox and in any other conforming filler. The
 * Stanley-Brown form prints three warning-sign lines; it does not require three
 * warning signs. So the count lives in its own extension, and this seed is how
 * SPiER's filler honours it.
 *
 * ⚠️ **Groups only.** formbox builds a repeating group's rows from the
 * response's items, so an occurrence with no answers is still a row; it builds a
 * repeating QUESTION's rows from answer values and drops an empty one. That is
 * why every numbered line on the safety plan is a one-field group.
 */
export function seedInitialRepeats(questionnaire: QuestionnaireResource): QuestionnaireResponseResource | undefined {
  const item = seedItems(questionnaire.item)
  if (item.length === 0) return undefined
  return {
    resourceType: 'QuestionnaireResponse',
    status: 'in-progress',
    ...(questionnaire.url ? { questionnaire: questionnaire.url } : {}),
    item,
  }
}
