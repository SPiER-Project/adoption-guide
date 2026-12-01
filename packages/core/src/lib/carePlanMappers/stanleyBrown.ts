import {
  LOINC_SYSTEM,
  SAFETY_PLAN_SECTION_SYSTEM,
  extractEntries,
  makeSuicidePreventionCarePlan,
  type GeneratedCarePlan,
  type QuestionnaireResponseResource,
} from './shared'

/**
 * The authors' notice, word for word as it is printed at the foot of the
 * Stanley-Brown Safety Plan (form dated 05-02-2024). The authors require it on
 * every copy of the plan, so the CarePlan carries it in `description`, the
 * profile fixes it there, and the print view prints it at the bottom.
 * `stanleyBrown.test.ts` holds it equal to the Questionnaire's `copyright`.
 */
export const STANLEY_BROWN_ATTRIBUTION =
  'The Stanley-Brown Safety Plan is copyrighted by Barbara Stanley, PhD & Gregory K. Brown, PhD (2008, 2021). ' +
  'Individual use of the Stanley-Brown Safety Plan form is permitted. Written permission from the authors is required ' +
  'for any changes to this form or use of this form in the electronic medical record. Additional resources are ' +
  'available from www.suicidesafetyplan.com.'

/**
 * The six step headings, in the form's order and words (its trailing colon
 * dropped). They are the CarePlan's `activity.detail.code.text`, so a plan read
 * in another EHR names its steps as the paper form does.
 */
export const STANLEY_BROWN_STEP_TITLES = [
  'STEP 1: WARNING SIGNS',
  'STEP 2: INTERNAL COPING STRATEGIES – THINGS I CAN DO TO TAKE MY MIND OFF MY PROBLEMS WITHOUT CONTACTING ANOTHER PERSON',
  'STEP 3: PEOPLE AND SOCIAL SETTINGS THAT PROVIDE DISTRACTION',
  'STEP 4: PEOPLE WHOM I CAN ASK FOR HELP DURING A CRISIS',
  'STEP 5: PROFESSIONALS OR PROFESSIONAL SERVICES I CAN CONTACT DURING A CRISIS',
  'STEP 6: MAKING THE ENVIRONMENT SAFER (PLAN FOR LETHAL MEANS SAFETY)',
] as const

/**
 * The label the form prints beside each field of a multi-field line. A
 * one-field line (a warning sign, a coping strategy, a safety step) has none on
 * the form, so none here. `stanleyBrown.test.ts` holds every label equal to its
 * Questionnaire item's `text`.
 */
export const STANLEY_BROWN_FIELD_LABELS: Readonly<Record<string, string>> = {
  '3-person-name': 'Name:',
  '3-person-contact': 'Contact:',
  '3-place-name': 'Place:',
  '3-place-address': 'Address:',
  '4-person-name': 'Name:',
  '4-person-contact': 'Contact:',
  '5-professional-name': 'Professional/Services Name:',
  '5-professional-phone': 'Phone:',
  '5-professional-emergency-contact': 'Emergency Contact:',
  '5-emergency-department-name': 'Emergency Department:',
  '5-emergency-department-address': 'Emergency Department Address:',
  '5-emergency-department-phone': 'Emergency Department Phone:',
  '5-crisis-line-phone': 'Crisis Line Phone (e.g. 988):',
}

/**
 * One entry as its line: `Name: Brother; Contact: 555-0102` — every filled
 * field, in the form's order, labelled as on the form.
 */
function lineText(entry: Record<string, string>): string {
  return Object.entries(entry)
    .filter(([, value]) => value)
    .map(([id, value]) => (STANLEY_BROWN_FIELD_LABELS[id] ? `${STANLEY_BROWN_FIELD_LABELS[id]} ${value}` : value))
    .join('; ')
}

/**
 * Number a step's entries as the form does — straight through the step, so
 * Step 3's places follow its people (1, 2 Name; 3, 4 Place) — one per line.
 */
function numbered(entries: Array<Record<string, string>>): string {
  return entries.map((entry, i) => `${i + 1}. ${lineText(entry)}`).join('\n')
}

/**
 * Transform a Stanley-Brown Safety Plan QuestionnaireResponse into a 6-activity
 * CarePlan: one activity per step, carrying its SPiER-local section code, the
 * form's step heading, and the step's lines — numbered and labelled as the form
 * prints them — in `detail.description`.
 *
 * ⚠️ Declared a second time in `ig/input/resources/maps/StanleyBrownQRToCarePlan.fml`;
 * both are compared against `scripts/fixtures/stanley-brown/careplan-expected.json`.
 * Change them together.
 */
export function generateCarePlan(questionnaireResponse: QuestionnaireResponseResource): GeneratedCarePlan {
  const items = questionnaireResponse?.item || []

  const steps = [
    extractEntries(items, '1-warning-sign', ['1-warning-sign-text']),
    extractEntries(items, '2-coping-strategy', ['2-coping-strategy-text']),
    [
      ...extractEntries(items, '3-person', ['3-person-name', '3-person-contact']),
      ...extractEntries(items, '3-place', ['3-place-name', '3-place-address']),
    ],
    extractEntries(items, '4-person', ['4-person-name', '4-person-contact']),
    [
      ...extractEntries(items, '5-professional', ['5-professional-name', '5-professional-phone', '5-professional-emergency-contact']),
      ...extractEntries(items, '5-emergency-department', ['5-emergency-department-name', '5-emergency-department-address', '5-emergency-department-phone']),
      ...extractEntries(items, '5-crisis-line', ['5-crisis-line-phone']),
    ],
    extractEntries(items, '6-safety-step', ['6-safety-step-text']),
  ].map(numbered)

  const sections = [
    { code: 'warning-signs', empty: 'No warning signs provided.' },
    { code: 'internal-coping', empty: 'No coping strategies provided.' },
    { code: 'social-distraction', empty: 'No people or social settings provided.' },
    { code: 'crisis-support', empty: 'No people to ask for help provided.' },
    { code: 'professional-support', empty: 'No professionals or services provided.' },
    { code: 'lethal-means-safety', empty: 'No lethal means safety plan provided.' },
  ]

  return makeSuicidePreventionCarePlan({
    response: questionnaireResponse,
    idSuffix: 'stanley-brown-safety-plan',
    profileUrl: 'http://thespierproject.org/fhir/StructureDefinition/spier-stanley-brown-safety-plan',
    noteText: 'DEMO ONLY — This CarePlan was generated client-side for demonstration purposes. No patient data has been stored or transmitted. This CarePlan uses the Hybrid model where core safety data is embedded in activity.description fields for maximum interoperability.',
    hasAnyData: steps.some(s => s.length > 0),
    extraCategories: [{ system: LOINC_SYSTEM, code: '87626-8', display: 'Suicide prevention note' }],
    title: 'Stanley-Brown Safety Plan',
    description: STANLEY_BROWN_ATTRIBUTION,
    activities: sections.map((section, i) => ({
      stepTitle: STANLEY_BROWN_STEP_TITLES[i],
      sectionCode: { system: SAFETY_PLAN_SECTION_SYSTEM, code: section.code },
      description: steps[i] || section.empty,
    })),
  })
}
