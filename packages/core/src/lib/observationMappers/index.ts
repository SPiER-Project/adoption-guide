/**
 * observationMappers — per-tool QuestionnaireResponse → Observation logic.
 *
 * Each tool's mapping lives in its own file (one screener / clinician form
 * per file). This index re-exports the shared types and the public
 * `mapResponseToObservations` dispatch function.
 *
 * Dispatch is primarily by `QuestionnaireResponse.questionnaire` canonical URL
 * (the FHIR R4 conformance field — see
 * https://hl7.org/fhir/R4/questionnaireresponse-definitions.html#QuestionnaireResponse.questionnaire).
 * Version-tolerant via `stripCanonicalVersion` so submissions tagged with
 * `…|0.1.0` and bare URLs both resolve to the same mapper.
 *
 * When the canonical doesn't match (a QR authored by a foreign EHR), a
 * three-tier fallback recognizes the instrument from its data (LOINC item
 * codes; optionally an answer-shape heuristic) and normalizes it into SPiER
 * shape so the same per-tool mapper runs — see ./fallbackDispatch.
 *
 * A mapper only maps: the caller saves the results, and under a SMART launch
 * that writes them to the connected EHR.
 *
 * See docs/plans/archive/repo-audit.md §4 for the per-tool split rationale.
 */

export type { RiskAlert, MapperResult, DispatchProvenance } from './shared'
export { RISK_LEVEL_ORDER, highestRiskLevel } from './shared'
export { INSTRUMENT_SIGNATURES, recognizeInstrument, normalizeToSpierQr } from './fallbackDispatch'
export type { InstrumentSignature, RecognitionResult } from './fallbackDispatch'

import type { MapperResult } from './shared'
import type { QuestionnaireResponseResource } from '../../types/fhir'
import { stripCanonicalVersion } from '../../data/catalog'
import { recognizeInstrument, normalizeToSpierQr } from './fallbackDispatch'
import { withRiskConcepts } from '../riskConcept'
import { mapPHQ9 } from './phq9'
import { mapASQ } from './asq'
import { mapBSSA } from './bssa'
import { mapPSS3 } from './pss3'
import { mapSAFET } from './safet'
import { mapSBQR } from './sbqr'
import { mapCSSRSScreener } from './cssrsScreener'
import { mapCSSRSSinceLastContact } from './cssrsSinceLastContact'
import { mapCSSRSPediatric } from './cssrsPediatric'
import { mapCSSRSFull } from './cssrsFull'
import { mapCAMSSectionA } from './camsSectionA'
import { mapCAMSSectionB } from './camsSectionB'
import { mapCAMSOutcomeDisposition } from './camsOutcomeDisposition'
import { mapPSSFull } from './pssFull'

// Re-export individual mappers for tests / direct invocation
export { mapPHQ9, mapASQ, mapBSSA, mapPSS3, mapSAFET, mapSBQR, mapCSSRSScreener, mapCSSRSSinceLastContact, mapCSSRSPediatric, mapCSSRSFull, mapCAMSSectionA, mapCAMSSectionB, mapCAMSOutcomeDisposition, mapPSSFull }

const SPIER_Q = 'http://thespierproject.org/fhir/Questionnaire'

// Canonical Questionnaire URL → per-tool mapper. URLs match the
// `valueCanonical` in each ActivityDefinition's sdc-questionnaire extension
// (ig/input/fsh/<tool>.fsh). When adding a new mapper, mirror the entry
// against the AD's canonical so a versioned QR still dispatches correctly.
// Exported so `check:extract` and `check:crosswalk` can RUN each mapper on
// synthetic responses and compare what it emits (scripts/lib/mapper-probes.mjs).
export const MAPPER_BY_QUESTIONNAIRE_URL: Record<string, (qr: QuestionnaireResponseResource) => MapperResult | null> = {
  [`${SPIER_Q}/PHQ-9`]: mapPHQ9,
  [`${SPIER_Q}/ASQ-Screening-Tool`]: mapASQ,
  [`${SPIER_Q}/BSSA`]: mapBSSA,
  [`${SPIER_Q}/PSS-3`]: mapPSS3,
  [`${SPIER_Q}/SAFE-T`]: mapSAFET,
  [`${SPIER_Q}/SBQ-R`]: mapSBQR,
  [`${SPIER_Q}/C-SSRS-Screener`]: mapCSSRSScreener,
  [`${SPIER_Q}/C-SSRS-Since-Last-Contact`]: mapCSSRSSinceLastContact,
  [`${SPIER_Q}/C-SSRS-Pediatric`]: mapCSSRSPediatric,
  [`${SPIER_Q}/C-SSRS-Full-Lifetime-Recent`]: mapCSSRSFull,
  [`${SPIER_Q}/CAMS-SSF5-SectionA`]: mapCAMSSectionA,
  [`${SPIER_Q}/CAMS-SSF5-SectionB`]: mapCAMSSectionB,
  [`${SPIER_Q}/CAMS-SSF5-OutcomeDisposition`]: mapCAMSOutcomeDisposition,
  [`${SPIER_Q}/PSS-Full`]: mapPSSFull,
}

/**
 * The canonicals this registry can map. Exported so `runtimeFhir.emit.test.ts`
 * can assert that EVERY mapper is exercised by some fixture rather than only the
 * ones the demo scenarios happen to include.
 *
 * ⚠️ That assertion is what keeps `check:outputs` honest. That gate reads the
 * emitted corpus, so its reach is the emitter's reach: a mapper nothing runs
 * produces no resource, its declared output profile looks unclaimed, and the
 * pressure is to allowlist rather than to fix. Six instruments were in exactly
 * that position — the scenarios cover nine canonicals, not fourteen.
 */
export const MAPPED_QUESTIONNAIRE_URLS = Object.keys(MAPPER_BY_QUESTIONNAIRE_URL)

export interface DispatchOptions {
  /**
   * Allow Tier-3 (answer-shape heuristic) recognition. Default `false`: a
   * shape-only match returns `null` rather than fabricating a risk tier from
   * a QR we can't confidently identify. Callers that want the heuristic
   * (e.g. an exploratory tool) opt in explicitly.
   */
  allowHeuristic?: boolean
}

/**
 * Dispatch a QuestionnaireResponse to the matching per-tool mapper.
 *
 * Tier 1 — the canonical `questionnaire` URL matches a SPiER Questionnaire
 * (highest confidence). Returns null for canonicals SPiER has no mapper for
 * (Stanley-Brown / CAMS Stabilization / CAMS Therapeutic produce CarePlans via
 * lib/carePlanMappers, not Observations).
 *
 * Tier 2/3 — the canonical didn't match, so `recognizeInstrument` identifies
 * the instrument from LOINC item codes (Tier 2, `confidence: 'code'`) or an
 * answer-shape heuristic (Tier 3, `confidence: 'shape'`, opt-in via
 * `allowHeuristic`). The foreign QR is normalized to SPiER shape and run
 * through the same mapper; the result carries a `dispatch` provenance marker
 * so callers can surface that the mapping was inferred, not canonical-matched.
 *
 * Returns null when no tier fires (no canonical + unrecognized shape).
 *
 * Every result comes back with its harmonized concept Observation beside it
 * (`riskConcept.ts`). That happens HERE, at the one dispatch every consumer
 * calls — the app's save, the writeback, the CDS service — rather than in any
 * one of them, so no path can emit an instrument result without its concept.
 */
export function mapResponseToObservations(
  qr: QuestionnaireResponseResource,
  opts: DispatchOptions = {},
): MapperResult | null {
  const result = dispatch(qr, opts)
  return result ? { ...result, observations: withRiskConcepts(result.observations) } : null
}

function dispatch(qr: QuestionnaireResponseResource, opts: DispatchOptions): MapperResult | null {
  const canonical: string | undefined = qr?.questionnaire
  if (canonical) {
    const direct = MAPPER_BY_QUESTIONNAIRE_URL[stripCanonicalVersion(canonical)]
    if (direct) return direct(qr)
  }

  const recognized = recognizeInstrument(qr)
  if (!recognized) return null
  if (recognized.confidence === 'shape' && !opts.allowHeuristic) return null

  const mapper = MAPPER_BY_QUESTIONNAIRE_URL[recognized.signature.spierCanonical]
  if (!mapper) return null

  // Null when an item was present with an answer the normalizer could not read
  // (#230). Deriving from the rest would score that item as a "No", so the
  // response is declined rather than half-mapped — see normalizeToSpierQr.
  const normalized = normalizeToSpierQr(
    qr,
    recognized.signature,
    recognized.confidence === 'shape',
  )
  if (!normalized) return null

  const result = mapper(normalized)
  if (!result) return null
  return {
    ...result,
    dispatch: {
      via: recognized.confidence,
      recognizedCanonical: recognized.signature.spierCanonical,
      submittedCanonical: canonical,
    },
  }
}
