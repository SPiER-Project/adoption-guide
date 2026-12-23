/**
 * Shared helpers and types for per-tool CarePlan mappers.
 *
 * Each per-tool mapper (./stanleyBrown.ts, ./camsStabilization.ts,
 * ./camsTherapeutic.ts) extracts the user's safety-plan content from a
 * QuestionnaireResponse, then calls `makeSuicidePreventionCarePlan` to
 * stamp out a uniform FHIR CarePlan shell with the right activities.
 *
 * Nothing here writes: the caller saves the plan, and under a SMART launch that
 * means to the connected EHR. So a plan never says it was not stored.
 */

import type { CarePlanProfileUrl } from '@spier/fhir-artifacts/generated/care-plan-profiles.generated'
import type { CarePlanResource, QuestionnaireResponseItem, QuestionnaireResponseResource } from '../../types/fhir'
import { derivedId } from '../fromResponse'
import { suicideRiskCategory } from '../conceptDomain'

// Re-export the QuestionnaireResponse shapes the per-tool mappers need.
export type { QuestionnaireResponseItem, QuestionnaireResponseResource } from '../../types/fhir'

// ─── Public types ─────────────────────────────────────────────

/** Terminology systems a CarePlan section code can come from. */
export const LOINC_SYSTEM = 'http://loinc.org'
export const CAMS_SECTION_SYSTEM = 'http://thespierproject.org/fhir/CodeSystem/cams-careplan-section'
/**
 * Section codes shared by the Stanley-Brown Safety Plan and the Crisis Response
 * Plan. SPiER-local: LOINC publishes nothing at safety-plan-section granularity.
 * Replaced seven LOINC codes that were asserted here for months — six of which
 * do not exist in LOINC, while 81344-4 resolves to healthcare-agent disclosure
 * authority rather than "reason for living" (issue #220). See
 * ig/input/fsh/safety-plan-section.fsh for the search behind that.
 */
export const SAFETY_PLAN_SECTION_SYSTEM = 'http://thespierproject.org/fhir/CodeSystem/safety-plan-section'

export interface CarePlanActivity {
  stepTitle: string
  /**
   * The section code that lands in `detail.code.coding`. Was `loincCode?: string`
   * until the CAMS CarePlan profiles started slicing `activity` on `detail.code`
   * (#95) — the CAMS sections with no published LOINC equivalent need a
   * SPiER-local code, so the system can no longer be assumed.
   */
  sectionCode?: { system: string; code: string }
  description: string
}

export interface GeneratedCarePlan {
  resource: CarePlanResource  // Full FHIR CarePlan JSON
  activities: CarePlanActivity[]
  isEmpty: boolean
}

// ─── QuestionnaireResponse extraction helpers ─────────────────

/**
 * Collect every valueString answer for the given linkId, walking nested
 * `item` and `answer.item` arrays. Used for repeating-text fields like
 * Stanley-Brown's warning-sign list.
 */
export function extractAnswers(items: QuestionnaireResponseItem[], linkId: string): string[] {
  const results: string[] = []
  function walk(itemList: QuestionnaireResponseItem[]) {
    for (const item of itemList) {
      if (item.linkId === linkId && item.answer) {
        for (const ans of item.answer) {
          if (ans.valueString) results.push(ans.valueString)
          if (ans.item) walk(ans.item)
        }
      }
      if (item.item) walk(item.item)
    }
  }
  walk(items)
  return results.filter(Boolean)
}

/**
 * Read the single valueString/valueText answer for the given linkId.
 * Used for one-shot free-text fields like CAMS Therapeutic Worksheet's
 * personal narrative.
 */
export function extractAnswer(items: QuestionnaireResponseItem[], linkId: string): string {
  for (const item of items) {
    if (item.linkId === linkId && item.answer?.[0]) {
      return item.answer[0].valueString || item.answer[0].valueText || ''
    }
    if (item.item) {
      const found = extractAnswer(item.item, linkId)
      if (found) return found
    }
  }
  return ''
}

/**
 * Extract pairs from a repeating group — e.g. a contact's name + phone
 * captured as two child items under a parent group's answer.item array.
 */
export function extractPairs(
  items: QuestionnaireResponseItem[],
  groupLinkId: string,
  fieldA: string,
  fieldB: string,
): Array<{ a: string; b: string }> {
  const pairs: Array<{ a: string; b: string }> = []

  /** Read one occurrence's two fields out of whichever list carries them. */
  function readPair(nestedItems: QuestionnaireResponseItem[]) {
    let a = ''
    let b = ''
    for (const nested of nestedItems) {
      if (nested.linkId === fieldA && nested.answer?.[0]?.valueString) a = nested.answer[0].valueString
      if (nested.linkId === fieldB && nested.answer?.[0]?.valueString) b = nested.answer[0].valueString
    }
    if (a || b) pairs.push({ a, b })
  }

  function walk(itemList: QuestionnaireResponseItem[]) {
    for (const item of itemList) {
      if (item.linkId === groupLinkId) {
        // Shape 1 — `answer[].item[]`. What this mapper originally read, what
        // its tests build, and what the FML map and golden file encode.
        for (const ans of item.answer ?? []) {
          if (ans.item) readPair(ans.item)
        }
        // Shape 2 — `item[]`, ONE occurrence per repeat. This is what FHIR
        // actually produces for a `type: group, repeats: true` item, and what
        // SPiER's own Questionnaire declares these contact steps to be.
        //
        // ⚠️ Shape 1 is NOT conformant: the HL7 validator rejects it with
        // "Items of type question should not have answers", while shape 2
        // validates clean. So a correctly-filled safety plan read only for
        // shape 1 yielded "No crisis contacts provided." — silently dropping
        // the contacts, which is the most safety-critical part of the plan.
        // Same family as #327, where every C-SSRS mapper read a `valueBoolean`
        // no Questionnaire declares; the fix there was the same one — read both
        // and keep the old shape valid.
        if (item.item?.some(child => child.linkId === fieldA || child.linkId === fieldB)) {
          readPair(item.item)
          continue // its children are this pair's fields, not further groups
        }
      }
      if (item.item) walk(item.item)
    }
  }
  walk(items)
  return pairs
}

/**
 * Read every occurrence of a repeating group as one record of its fields —
 * e.g. Stanley-Brown's Step 5 professional: name, phone and emergency contact.
 * The N-field generalisation of `extractPairs`, for forms whose every numbered
 * line is its own group.
 *
 * Reads only the CONFORMANT nesting — one repeated `item` per occurrence, the
 * fields nested under it — which is what FHIR defines for a `type: group,
 * repeats: true` item and what `@formbox/renderer` emits. `extractPairs` also
 * reads `answer[].item[]` for the sake of responses written before #419; no
 * response to a form read by this function was ever written in that shape.
 *
 * An occurrence with every field blank is dropped: the filler opens with empty
 * rows (`seedInitialRepeats`), and an untouched row is not an entry. A missing
 * field reads as ''.
 */
export function extractEntries<F extends string>(
  items: QuestionnaireResponseItem[],
  groupLinkId: string,
  fields: readonly F[],
): Array<Record<F, string>> {
  const entries: Array<Record<F, string>> = []
  function walk(itemList: QuestionnaireResponseItem[]) {
    for (const item of itemList) {
      if (item.linkId === groupLinkId) {
        const entry = Object.fromEntries(fields.map(f => [f, ''])) as Record<F, string>
        for (const child of item.item ?? []) {
          const value = child.answer?.[0]?.valueString
          if (value && (fields as readonly string[]).includes(child.linkId ?? '')) entry[child.linkId as F] = value
        }
        if (fields.some(f => entry[f] !== '')) entries.push(entry)
        continue // its children are this occurrence's fields, not further groups
      }
      if (item.item) walk(item.item)
    }
  }
  walk(items)
  return entries
}

// ─── CarePlan shell factory ───────────────────────────────────

/**
 * Stamp out a uniform suicide-prevention CarePlan with the supplied
 * activities. Each activity becomes a CarePlan.activity entry; its
 * sectionCode (if present) goes into detail.code.coding, stepTitle into
 * detail.code.text, description into detail.description.
 *
 * `hasAnyData` is supplied by the caller because the empty-state check
 * needs to see the raw extracted strings — the activity descriptions
 * here may already have "No xxx provided." defaults applied.
 */
export function makeSuicidePreventionCarePlan(options: {
  /** The response this plan records: its id and subject are the plan's. */
  response: QuestionnaireResponseResource
  /** What distinguishes this plan among the response's results — `stanley-brown-safety-plan`. */
  idSuffix: string
  /**
   * Canonical URL of the SPiER CarePlan profile this resource conforms to.
   * The union is generated at prebuild time from every StructureDefinition
   * in packages/fhir-artifacts/generated/ whose `type === "CarePlan"` — see
   * scripts/copy-fhir.mjs. FSH (ig/input/fsh/<tool>.fsh) is the single
   * source of truth; adding a new CarePlan profile in FSH automatically
   * expands this union on the next `npm run copy-fhir`.
   */
  profileUrl: CarePlanProfileUrl
  /** A sentence for whoever uses the plan. Omitted when there is none to add. */
  noteText?: string
  activities: CarePlanActivity[]
  hasAnyData: boolean
  /**
   * Extra `category` codings appended after the SNOMED treatment-escalation-plan
   * code. The narrative safety plans (Stanley-Brown, CRP) pass LOINC 87626-8
   * "Suicide prevention note" here — the one real, verified standard code that
   * applies to these artifacts, at document rather than section level.
   *
   * Opt-in rather than unconditional: the CAMS CarePlans share this factory, and
   * their IG examples (#219) do not carry 87626-8, so emitting it for everyone
   * would put the runtime output out of step with the published examples.
   */
  extraCategories?: Array<{ system: string; code: string; display: string }>
  /**
   * `CarePlan.title` and `CarePlan.description`, for a plan whose source form
   * names itself and carries a notice that must travel with it — the
   * Stanley-Brown Safety Plan's authors require their attribution on every
   * copy of the plan. Omitted by the other plans.
   */
  title?: string
  description?: string
}): GeneratedCarePlan {
  const resource: CarePlanResource = {
    resourceType: 'CarePlan',
    id: derivedId(options.response, options.idSuffix),
    meta: {
      profile: [options.profileUrl],
    },
    status: 'active',
    intent: 'plan',
    ...(options.title ? { title: options.title } : {}),
    ...(options.description ? { description: options.description } : {}),
    category: [
      {
        coding: [
          {
            system: 'http://snomed.info/sct',
            code: '735324008',
            display: 'Treatment escalation plan (record artifact)',
          },
        ],
      },
      ...(options.extraCategories ?? []).map(c => ({ coding: [c] })),
      suicideRiskCategory(),
    ],
    // The response's patient, not a placeholder: this said `Patient/demo-patient`
    // on every plan, and was right only because the SMART source re-stamps the
    // patient before writing.
    ...(options.response.subject ? { subject: options.response.subject } : {}),
    // The plan is in effect from the moment the response was authored. The
    // Stage-8 measure "Safety Plan In Place Before Transition" reads
    // `period.start` — in the CQL and in measures.ts alike — and this wrote
    // neither element, so no plan the app saved could ever meet it. `created` is
    // the record's authoring time, which here is the same instant.
    ...(options.response.authored
      ? { created: options.response.authored, period: { start: options.response.authored } }
      : {}),
    addresses: [{ display: 'Risk for suicide' }],
    activity: options.activities.map(a => ({
      detail: {
        code: a.sectionCode
          ? { coding: [{ system: a.sectionCode.system, code: a.sectionCode.code }], text: a.stepTitle }
          : { text: a.stepTitle },
        status: 'in-progress',
        description: a.description,
      },
    })),
    ...(options.noteText ? { note: [{ text: options.noteText }] } : {}),
  }

  return {
    resource,
    activities: options.activities,
    isEmpty: !options.hasAnyData,
  }
}
