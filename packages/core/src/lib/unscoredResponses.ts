/**
 * The risk results a chart is missing: a completed form on file whose result is
 * not, scored here from the form's own answers.
 *
 * ⚠️ **A form without its results is an ordinary chart, not a corrupt one.** The
 * writeback stores the response first and its Observations after, one at a time;
 * an EHR may refuse them, or not accept Observations at all. The pathway reads
 * risk only off Observations, so until 2026-12-22 a positive PHQ-9 in that state
 * read "Nothing is due … no risk identified".
 *
 * ⚠️ **What is stored always wins.** Nothing is derived beside a stored result
 * for the same form — whatever its value or status, since an EHR that corrected
 * or retracted a score has said something the raw answers would contradict.
 *
 * ⚠️ **Read-side only, and never on the chart.** These are the evaluator's
 * reading; nothing writes them or lists them as on file.
 */
import { bestArtifactDate } from './artifactDate'
import { tierForCodings } from './conceptCrosswalk'
import { deriveFromResponse } from './deriveFromResponse'
import { timeOf } from './recordQueries'
import { isRiskConcept, PHQ9_ITEM9_LOINC, RISK_CONCEPT_LOINC, tierForResult } from './riskConcept'
import type { ObservationResource, StoredResponse } from '../types/fhir'

/** PHQ-9 item 9, the item the published positive-screen gate reads. */
export function isPhq9Item9(o: ObservationResource): boolean {
  const codings = (o as { code?: { coding?: Array<{ system?: string; code?: string }> } }).code?.coding
  return !!codings?.some(c => c.system === 'http://loinc.org' && c.code === PHQ9_ITEM9_LOINC)
}

/** Whether the pathway can read risk off this result: item 9, or a harmonized tier. */
function readable(o: ObservationResource): boolean {
  if (isPhq9Item9(o)) return typeof o.valueInteger === 'number'
  return isRiskConcept(o) && !!tierForCodings(o.valueCodeableConcept?.coding)
}

/**
 * Whether this stored result settles its form's risk, so nothing is derived
 * beside it. A readable one does, and so does one that states the risk level in
 * terms nothing translates (an uncoded CAMS rating, a screen marked not done).
 * One that WOULD translate does not: that is an instrument's own result whose
 * harmonized tier was the part the EHR refused.
 */
function settles(o: ObservationResource): boolean {
  if (readable(o)) return true
  const codings = (o as { code?: { coding?: Array<{ code?: string }> } }).code?.coding
  return !!codings?.some(c => c.code === RISK_CONCEPT_LOINC) && !tierForResult(o)
}

/** The `Type/id` in a relative, absolute or versioned reference. */
function targetOf(reference: string | undefined): string | undefined {
  return reference?.match(/([A-Za-z]+\/[^/]+)(?:\/_history\/[^/]+)?$/)?.[1]
}

function sourcesOf(o: ObservationResource): string[] {
  return ((o as { derivedFrom?: Array<{ reference?: string }> }).derivedFrom ?? [])
    .map(d => targetOf(d.reference))
    .filter((t): t is string => !!t)
}

/** Only a finished form is an answer; an abandoned or retracted one is not. */
const FINISHED = new Set(['completed', 'amended'])

export function resultsFromUnscoredResponses(
  responses: StoredResponse[],
  observations: ObservationResource[],
): ObservationResource[] {
  const byId = new Map(observations.filter(o => !!o.id).map(o => [`Observation/${o.id}`, o]))

  /** Is `o` a result of this form? Directly, or through the result it harmonizes. */
  const isResultOf = (o: ObservationResource, response: string, at: number): boolean => {
    // One step back: a concept names the instrument result it was read from.
    const chain = [o, ...sourcesOf(o).map(s => byId.get(s)).filter(s => s !== undefined)]
    if (chain.some(link => sourcesOf(link).includes(response))) return true
    // An EHR need not keep the link. The writeback dates a result at its form,
    // to the instant, so that is the match when no form is named at all.
    const namesAForm = chain.some(link => sourcesOf(link).some(s => s.startsWith('QuestionnaireResponse/')))
    return !namesAForm && timeOf(bestArtifactDate(o)) === at
  }

  const results = observations.filter(settles)
  return responses.flatMap(({ resource }) => {
    if (!FINISHED.has(String(resource.status))) return []
    const response = `QuestionnaireResponse/${resource.id}`
    const at = timeOf(bestArtifactDate(resource))
    if (results.some(o => isResultOf(o, response, at))) return []
    return (deriveFromResponse(resource)?.observations ?? []).filter(readable)
  })
}
