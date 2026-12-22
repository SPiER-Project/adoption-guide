/**
 * The FHIR queries SPiER's `patient-view` service asks an EHR to run: the same
 * reads the chart makes, for every bucket the pathway is evaluated from.
 *
 * ⚠️ No `status` filter, unlike the template this replaced. A retracted form or
 * result has to arrive to be recognised as retracted.
 */
import { SLICE_READS } from '../dataSource/chartReads'

const PATHWAY_READS = SLICE_READS.filter(read => read.pathway)

/** Prefetch key → query template, as the discovery document publishes it. */
export const PATIENT_VIEW_PREFETCH: Record<string, string> = Object.fromEntries(
  PATHWAY_READS.map(read => [read.key, `${read.type}?patient={{context.patientId}}${read.params}`]),
)

/**
 * The keys nothing can be recommended without: the two reads whose failure the
 * chart shows as an error rather than as an empty record.
 */
export const REQUIRED_PREFETCH: string[] = PATHWAY_READS.filter(read => read.core).map(read => read.key)
