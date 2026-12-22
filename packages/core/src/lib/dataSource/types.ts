/**
 * FhirDataSource — the boundary between "the app wants FHIR resources for a
 * patient" and "where those resources come from."
 *
 * The current localStorage/scenario store is one implementation
 * (`LocalDataSource`); a live SMART-on-FHIR backed source is another. The
 * interface is deliberately async-first — even though `LocalDataSource`
 * resolves synchronously — so an HTTP-backed source can implement it without
 * pretending network reads are instant.
 *
 * Two principles constrain the shape:
 *  1. Derivation (QuestionnaireResponse → Observations / risk alert) is NOT the
 *     data source's job. It's business logic (`deriveFromResponse`). The source
 *     only persists what it's handed.
 *  2. No synchronous returns and no localStorage assumptions leak into the
 *     interface, so an HTTP source is implementable against it. (The one
 *     concession is the OPTIONAL `getSliceSync` hydration hook — see below.)
 */
import type { DataSourceFailure } from './failure'
import type { RiskAlert } from '../observationMappers'
import type { RegistryPatient } from '../registry'
import type {
  ConditionResource,
  FhirResource,
  ObservationResource,
  PatientSlice,
  StoredResponse,
} from '../../types/fhir'

/**
 * The artifacts derived from a QuestionnaireResponse by `deriveFromResponse`.
 * Mirrors `MapperResult` but is the currency the data source persists: the
 * source appends `observations` and `conditions` and upserts `riskAlert`
 * (replacing any prior alert for the same tool). `null` when the QR has no mapper — the source then
 * stores only the response.
 */
export interface DerivedArtifacts {
  observations: ObservationResource[]
  /** Always present, usually empty — see `MapperResult.conditions`. */
  conditions: ConditionResource[]
  riskAlert: RiskAlert
}

/** What a saved response left behind. */
export interface ResponseSave {
  /**
   * Set when the server refused part of it. A part it never accepts, or one the
   * site turned off, is not a refusal: that is every save there, and the
   * scorecard is where it is explained.
   */
  refused: DataSourceFailure | null
  /** Whether every derived result is on the chart, so another resource may name one. */
  resultsStored: boolean
}

export interface FhirDataSource {
  /**
   * Full artifact slice for a patient. A `null` patientId is the blank
   * "no patient selected" slice. Implementations may seed missing slices from
   * static scenario data (idempotently) as part of this read.
   */
  getSlice(patientId: string | null): Promise<PatientSlice>

  /**
   * OPTIONAL synchronous read, used only for initial state hydration so the
   * first paint isn't an empty chart. Sources that can resolve without I/O
   * (local / in-memory) implement it; async-only sources (HTTP) omit it and the
   * caller falls back to an empty slice until `getSlice` resolves. Must be
   * consistent with `getSlice` (same seeding behavior).
   */
  getSliceSync?(patientId: string | null): PatientSlice

  /**
   * Every named patient's slice at once — the CASELOAD's read, not the chart's.
   *
   * ⚠️ **OPTIONAL, and a caller must be able to do without it.** `getSlice` is
   * per patient, so a cohort of fourteen is fourteen reads of fourteen searches
   * each: 196 cross-origin requests, each preflighted, to draw a page of
   * summary tiles (clinical-app audit §1.12, measured in §8.8). A source that
   * can answer for several patients in fewer requests implements this; one that
   * cannot omits it, and the caller loops `getSlice`.
   *
   * ⚠️ **Not a batch API and not paging.** It answers for the ids it is given
   * and nothing else. An id the source cannot read is absent from the map
   * rather than mapped to an empty slice — "I could not read this chart" and
   * "this chart is empty" are the two answers this repo keeps insisting on
   * telling apart.
   */
  getSlices?(patientIds: string[]): Promise<Map<string, PatientSlice>>

  /**
   * The cohort this source can answer for — the roster a population app indexes
   * across (#401, blocker 2's second half).
   *
   * ⚠️ **OPTIONAL, and its absence is meaningful.** A source that cannot serve a
   * cohort must not pretend to: a patient-bound SMART session is exactly such a
   * source, and the population lens has to SAY it is showing one patient rather
   * than silently rendering a caseload of one — or, worse, falling back to
   * bundled demo rows and presenting them as a server read. That was blocker 1
   * (#390). So this returns `null` for "I cannot answer that", which is a
   * different answer from `[]` ("I can, and it is empty").
   *
   * ⚠️ **Deliberately NOT a FHIR search contract.** No paging, no filters, no
   * `_count`. The question a worklist asks is "who is on the panel", and on this
   * demo's scale the answer is a list. Modelling paging here would be inventing
   * a contract with one implementation and no caller — and
   * `mock-patient-smart-launch.md` §8 is explicit that how a registry scopes
   * itself on a real server is design work, not a refactor. The settled answer
   * for a `user/*.read` grant against the mock is "every patient it holds"
   * (`user-scoped-smart-launch.md`); a narrower panel concept is new product
   * scope, and it would arrive as a parameter here rather than a reshape.
   *
   * ⚠️ `recommendedNextStep` is `null` from any server-backed source, and that
   * is not a gap to paper over. It is the one registry field no FHIR resource
   * carries — hand-curated in demo-population's `next-steps.json` — so a cohort read
   * over real Patients cannot produce it, and callers derive the next step from
   * the pathway instead. See `RegistryPatient`.
   */
  listCohort?(): Promise<RegistryPatient[] | null>

  /**
   * Persist a QuestionnaireResponse plus its pre-derived artifacts. `derived`
   * is `null` when the QR has no mapper (only the response is stored).
   *
   * Rejects only when nothing landed. What the server refused beside a form that
   * did land comes back in the result, so the caller can say so.
   */
  saveResponse(
    patientId: string | null,
    entry: StoredResponse,
    derived: DerivedArtifacts | null,
  ): Promise<ResponseSave>

  /**
   * Persist a non-QuestionnaireResponse artifact (Communication / Observation /
   * CarePlan), routing it into the right slice array by `resourceType`.
   */
  saveArtifact(patientId: string | null, resource: FhirResource): Promise<void>

  /**
   * Subscribe to change notifications so React state can track mutations
   * (including ones made outside the current render, e.g. another tab or a
   * future live-source push). Returns an unsubscribe function.
   */
  subscribe(listener: () => void): () => void
}
