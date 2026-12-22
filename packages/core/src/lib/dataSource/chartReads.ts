/**
 * What is read to draw one patient's chart. Data only, and light to import: the
 * mock EHR's Worker takes this table without taking the tool catalog with it.
 * Turning the results into a slice is `chartSlice.ts`.
 */
import { CAMS_DRIVER_CATEGORY } from '../camsDriverCategory'
import type { FhirResource } from '../../types/fhir'

/** Where one search's results land while a slice is being assembled. */
export type SliceKey =
  | 'questionnaireResponses'
  | 'surveyObservations'
  | 'procedureObservations'
  | 'carePlans'
  | 'communications'
  | 'episodes'
  | 'flags'
  | 'tasks'
  | 'documentReferences'
  | 'serviceRequests'
  | 'appointments'
  | 'consents'
  | 'procedures'
  | 'conditions'
  | 'encounters'

export type SliceBuckets = Record<SliceKey, FhirResource[]>

export interface SliceRead {
  key: SliceKey
  type: string
  params: string
  /**
   * The chart's core data: a failure here surfaces as the chart's error state.
   * Everything else is best-effort — a server may not grant those scopes, and
   * the chart still works without them. It leaves an empty bucket AND the key on
   * `PatientSlice.unread`, so no surface reads the failure as "none on file".
   */
  core?: true
  /**
   * The pathway's recommendations are read from this bucket (`PathwayRecord`),
   * so a CDS client has to hand it over: `cdsHooks/patientViewPrefetch.ts`.
   */
  pathway?: true
}

/**
 * The fifteen searches a chart slice is made of.
 *
 * ⚠️ **One table, because it has four readers:** the chart (`getSlice`), the
 * caseload (`getSlices`), the prefetch the CDS service asks a host for, and the
 * mock EHR that answers it. The service used to ask for completed forms only,
 * and its cards disagreed with the chart for three demo patients.
 */
export const SLICE_READS: SliceRead[] = [
  { key: 'questionnaireResponses', type: 'QuestionnaireResponse', params: '', core: true, pathway: true },
  { key: 'surveyObservations', type: 'Observation', params: '&category=survey', core: true, pathway: true },
  // Stage-4 means-safety actions are category `procedure`, not `survey` — they
  // record what was secured, not an instrument's answers. Best-effort so a
  // server that rejects the second query still returns a usable chart.
  { key: 'procedureObservations', type: 'Observation', params: '&category=procedure', pathway: true },
  { key: 'carePlans', type: 'CarePlan', params: '', pathway: true },
  { key: 'communications', type: 'Communication', params: '', pathway: true },
  // Stage 7 (Track Risk Over Time).
  { key: 'episodes', type: 'EpisodeOfCare', params: '', pathway: true },
  { key: 'flags', type: 'Flag', params: '' },
  { key: 'tasks', type: 'Task', params: '' },
  // Stage 5 (Coordinate Handoffs).
  { key: 'documentReferences', type: 'DocumentReference', params: '', pathway: true },
  { key: 'serviceRequests', type: 'ServiceRequest', params: '' },
  { key: 'appointments', type: 'Appointment', params: '' },
  { key: 'consents', type: 'Consent', params: '' },
  // Stage 4 (Document Safety Actions) — the lethal-means counseling Procedure
  // the Stage-8 measure counts.
  { key: 'procedures', type: 'Procedure', params: '', pathway: true },
  // The problems an instrument recorded (CAMS Section B's drivers), narrowed by
  // their marker category: an unfiltered read would pull the EHR's whole problem
  // list into a bucket that means "recorded by a SPiER instrument".
  {
    key: 'conditions',
    type: 'Condition',
    params: `&category=${encodeURIComponent(`${CAMS_DRIVER_CATEGORY.system}|${CAMS_DRIVER_CATEGORY.code}`)}`,
  },
  // #263 correlation hinge: without it the chart still renders, it just cannot
  // group artifacts by contact.
  { key: 'encounters', type: 'Encounter', params: '' },
]
