import { createContext, useContext } from 'react'
import type { PatientDisplay } from '../data/demoPatient'
import type { RiskAlert } from '@spier/core/lib/observationMappers'
import type { RegistryPatient } from '@spier/core/lib/registry'
import type { FhirDataSource } from '@spier/core/lib/dataSource/types'
import type { SliceKey } from '@spier/core/lib/dataSource/chartReads'
import type { DataSourceFailure, SaveOutcome } from '@spier/core/lib/dataSource/failure'
import type { WritebackReport } from '@spier/core/lib/writeback/types'
import type {
  AppointmentResource,
  CarePlanResource,
  CommunicationResource,
  ConditionResource,
  ConsentResource,
  DocumentReferenceResource,
  EncounterResource,
  EpisodeOfCareResource,
  FlagResource,
  ServiceRequestResource,
  TaskResource,
  FhirResource,
  ObservationResource,
  PatientResource,
  ProcedureResource,
  QuestionnaireResponseResource,
  ScenarioEncounter,
  StoredResponse,
} from '@spier/core/types/fhir'

// The patient context object, its value type and its hook. Deliberately NOT a
// .tsx and holding no component: React Fast Refresh only preserves state for a
// module whose exports are all components, so pairing this hook with the
// provider made that module incompatible — and this is the context whose loss
// hurts most on an edit, since it holds the active patient and the whole chart
// slice. The provider lives in PatientProvider.tsx.

/**
 * A population patient's static demographics + curated next-step rationale.
 * Live pathway/risk/activity state is derived from FHIR data (see
 * `lib/registry.ts`) rather than read off this record.
 */
export type PopulationPatient = RegistryPatient

export interface PatientContextType {
  /**
   * The ACTIVE data source — `SmartDataSource` when a SMART session is live,
   * otherwise the injected local one. Exposed so population-scale consumers
   * (`PopulationView`, `MeasureDashboard`) can read through the seam instead of
   * importing `localDataSource` directly, which is what made them local-only
   * under SMART (#390).
   *
   * ⚠️ It is per-patient by design (`getSlice(patientId)`), and a SMART token is
   * bound to ONE patient. There is deliberately no cross-patient/cohort read
   * here: adding one needs a user-scoped launch and a decision about what "the
   * caseload" means on a real server — `mock-patient-smart-launch.md` §8 calls
   * that genuine design work, and `embedded-panel-smart-launch.md` §6.3 lists it
   * as the second of two blockers. This closes the first.
   */
  dataSource: FhirDataSource
  patient: PatientResource
  patientDisplay: PatientDisplay
  isSmartConnected: boolean
  /**
   * A SMART session exists, patient or no patient.
   *
   * ⚠️ Distinct from `isSmartConnected`, which means "there is a patient in
   * context". A worklist launch (#401) is connected with NO patient, so anything
   * asking "may I use bundled demo data" must consult this one — see the note in
   * `PatientProvider`.
   */
  isSmartSession: boolean
  /** Null when no patient is selected (blank "play with forms" state). */
  activePatientId: string | null
  populationPatient: PopulationPatient | null
  /** The full population registry, for patient-switcher UIs. */
  populationPatients: PopulationPatient[]
  /**
   * Read-only scenario walkthrough timeline for the active patient. Sourced
   * directly from the static scenario (not the mutable store) so submitted
   * assessments never alter it. Empty for blank/SMART patients or scenarios
   * without an authored timeline.
   */
  walkthrough: ScenarioEncounter[]
  carePlans: CarePlanResource[]
  /** Resolves when the write has settled; never rejects. */
  addCarePlan: (carePlan: CarePlanResource) => Promise<SaveOutcome>
  responses: StoredResponse[]
  /** Resolves when the write has settled; never rejects. Say "saved" only on `landed`. */
  addResponse: (name: string, resource: QuestionnaireResponseResource) => Promise<SaveOutcome>
  observations: ObservationResource[]
  communications: CommunicationResource[]
  /** Stage-7 (Track Risk Over Time) artifacts — see lib/riskEpisode.ts helpers. */
  episodes: EpisodeOfCareResource[]
  flags: FlagResource[]
  tasks: TaskResource[]
  /**
   * Real FHIR Encounters — the #263 correlation hinge. Surfaced so a consumer can
   * group artifacts by episode (`lib/episodeRecord.ts`); phase 4 added the bucket
   * to `PatientSlice` but never exposed it here, which is part of why the read
   * side did not exist.
   */
  encounters: EncounterResource[]
  /** Stage-5 (Coordinate Handoffs) artifacts — see lib/handoffs.ts helpers. */
  documentReferences: DocumentReferenceResource[]
  serviceRequests: ServiceRequestResource[]
  appointments: AppointmentResource[]
  consents: ConsentResource[]
  /** Stage-4 lethal-means counseling Procedures — read by the Stage-8 measure. */
  procedures: ProcedureResource[]
  /**
   * The problems a clinician recorded on a form — CAMS Section B's suicide
   * drivers. Read by *What's on file*, which lists them as the patient's
   * problems.
   */
  conditions: ConditionResource[]
  riskAlerts: RiskAlert[]
  /**
   * The parts of this chart the EHR refused or failed to return. Their lists
   * above are empty and that does not mean "none": anything that speaks about a
   * record's absence has to ask here first (`UnreadRecordsNotice`).
   */
  unread: readonly SliceKey[]
  /**
   * Append a non-Questionnaire workflow artifact, routing it into the right
   * slice array by `resourceType`. Stamps `_savedAt`. (QuestionnaireResponses
   * go through `addResponse`, which also derives Observations.)
   *
   * Resolves when the write has settled; never rejects. A recorder saves through
   * `useRecorder`, which waits for this before it says anything was recorded.
   */
  addArtifact: (resource: FhirResource) => Promise<SaveOutcome>
  /**
   * True while an async data source (SMART) is fetching the chart slice.
   * Always false for the synchronous local source.
   */
  isSliceLoading: boolean
  /**
   * Read or write failure from the data source — SMART server errors surface
   * here instead of silently falling back to local storage. Null when healthy.
   *
   * ⚠️ **A code, not a message.** It was the thrown string until 2026-10-07,
   * and the chart printed it: resource types, HTTP statuses and the server's
   * OperationOutcome text, in front of the clinician. Word `kind`; `detail` is
   * the wire-vocabulary original, for inspection only (`failure.ts`).
   */
  dataSourceError: DataSourceFailure | null
  /**
   * Outcome of the most recent SMART writeback (#350), rendered by
   * `WritebackScorecard` as a site-readiness diagnostic. Null under the local
   * source and before the first submission of a SMART session — the ladder only
   * runs against a real FHIR server, since the Tier-0 floor is meaningless
   * against localStorage and capability probing has nothing to probe.
   */
  writebackReport: WritebackReport | null
}

export const PatientContext = createContext<PatientContextType | undefined>(undefined)

export function usePatient() {
  const context = useContext(PatientContext)
  if (context === undefined) {
    throw new Error('usePatient must be used within a PatientProvider')
  }
  return context
}
