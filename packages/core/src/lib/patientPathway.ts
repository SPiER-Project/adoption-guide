import { STAGES, toolForQuestionnaireUrl, type Tool } from '../data/catalog'
import type { CarePlanProfileUrl } from '@spier/fhir-artifacts/generated/care-plan-profiles.generated'
import type { StageId } from '@spier/fhir-artifacts/generated/stage-ids.generated'
import { isStanding, withdrawnIn } from './standing'

export type StageStatus = 'not-started' | 'active' | 'complete'

/**
 * The subset of QuestionnaireResponse we care about for pathway lookup.
 * `questionnaire` is the canonical URL of the source Questionnaire (FHIR
 * R4 conformance field — see https://hl7.org/fhir/R4/questionnaireresponse-definitions.html#QuestionnaireResponse.questionnaire).
 */
export interface QuestionnaireResponseLike {
  questionnaire?: string
  [k: string]: unknown
}

export function toolForResponse(qr: QuestionnaireResponseLike | undefined): Tool | undefined {
  return toolForQuestionnaireUrl(qr?.questionnaire)
}

export function stageForResponse(qr: QuestionnaireResponseLike | undefined): string | undefined {
  return toolForResponse(qr)?.stageId
}

/**
 * The SPiER pathway-stage CodeSystem. A coding/tag against this system whose
 * `code` is a known stage id binds a resource to that pathway stage. Exported
 * so resource producers (e.g. the workflow recorder) can stamp `meta.tag`.
 */
export const PATHWAY_STAGE_SYSTEM = 'http://thespierproject.org/fhir/CodeSystem/spier-pathway-stage'

/**
 * Which pathway stage each CarePlan profile belongs to (#263 phase 5).
 *
 * This replaces an id-substring regex (`/stanley-brown/i` and three siblings) that
 * resolved stage by pattern-matching `CarePlan.id`. Keying on the profile
 * canonical instead is better in three ways: an id is a local convention while a
 * profile is a declared claim, the value is already present on every CarePlan the
 * app emits, and — because the key type is the GENERATED union from
 * `care-plan-profiles.generated.ts` — adding a CarePlan profile in FSH fails the
 * typecheck until someone assigns it a stage. The regex silently returned
 * `undefined` for anything it had not been taught.
 *
 * ⚠️ This mapping lives only here. No FHIR artifact records it: the IG's four
 * CarePlan examples carry no pathway-stage tag, and neither does the runtime
 * builder in `lib/carePlanMappers/shared.ts`. Stamping it onto the resources
 * would be the more FHIR-native answer, but the Stanley-Brown CarePlan is
 * compared byte-for-byte against a golden file shared with its FML map
 * (`scripts/fixtures/stanley-brown/careplan-expected.json`), and the parity
 * normalizer does not exclude `meta` — so adding a tag there is a change to the
 * declared transformation, not a display detail. Worth doing deliberately, not as
 * a side effect of deleting a regex.
 */
const CAREPLAN_PROFILE_STAGES: Record<CarePlanProfileUrl, StageId> = {
  'http://thespierproject.org/fhir/StructureDefinition/spier-stanley-brown-safety-plan':
    'document-safety-actions',
  'http://thespierproject.org/fhir/StructureDefinition/spier-cams-stabilization-plan':
    'document-safety-actions',
  'http://thespierproject.org/fhir/StructureDefinition/spier-crisis-response-plan': 'document-safety-actions',
  'http://thespierproject.org/fhir/StructureDefinition/spier-cams-therapeutic-worksheet': 'define-risk-picture',
}

// Widened to `Set<string>` deliberately: this membership-tests CODES OFF LIVE
// FHIR DATA (`stageFromCodings` below reads `Coding.code` from an arbitrary
// resource's `meta.tag` / `category`), which stays a plain string per the
// "never narrow live-data resolution" rule — a `Set<StageId>` would reject
// that comparison at compile time even though checking an untrusted string
// against the known stage ids is exactly what this Set is for.
const STAGE_IDS: Set<string> = new Set(STAGES.map((s) => s.id))

/** Minimal shape we read off any FHIR resource for pathway-stage resolution. */
export interface FhirResourceLike {
  resourceType?: string
  id?: string
  questionnaire?: string
  meta?: { tag?: { system?: string; code?: string }[]; profile?: string[] }
  category?: CategoryLike
  [k: string]: unknown
}

/**
 * `category` as FHIR R4 actually types it, which is BOTH shapes.
 *
 * Most types SPiER touches make it `0..*` (CarePlan, Observation, Communication,
 * Consent, ServiceRequest, DocumentReference, Flag), but `Procedure.category` is
 * capped at `0..1` in R4 — it only becomes `0..*` in R5 — so a Procedure carries a
 * bare CodeableConcept there, not an array of one. The repo already knew this: it
 * is why `lethalMeans.ts` assigns `category: suicideRiskCategory()` unwrapped, and
 * why the data dictionary records that the domain category is "1..1 and assigned
 * directly rather than sliced".
 *
 * Declaring the field array-only was therefore a type that contradicted the
 * artifacts, and it type-checked the `.flatMap` below over a value that can be an
 * object — a crash the compiler was actively vouching for.
 */
type CategoryLike =
  | { coding?: { system?: string; code?: string }[] }
  | { coding?: { system?: string; code?: string }[] }[]

/** Both `category` shapes, flattened to the codings they carry. */
function categoryCodings(category: CategoryLike | undefined): { system?: string; code?: string }[] {
  if (!category) return []
  const concepts = Array.isArray(category) ? category : [category]
  return concepts.flatMap((cat) => cat?.coding ?? [])
}

function stageFromCodings(
  codings: { system?: string; code?: string }[] | undefined,
): string | undefined {
  return codings?.find(
    (c) => c.system === PATHWAY_STAGE_SYSTEM && !!c.code && STAGE_IDS.has(c.code),
  )?.code
}

/** What `derivedFrom` points through: the chart's other Observations. */
type DerivedFromNode = { id?: string; derivedFrom?: Array<{ reference?: string }> }

/**
 * The QuestionnaireResponse ids a resource was derived from, following
 * `derivedFrom` THROUGH intermediate Observations.
 *
 * ⚠️ **The hop through an Observation is the concept layer's shape.** A
 * harmonized concept is `derivedFrom` the instrument result it translates, and
 * only that result points at the form — exactly the published FML maps'
 * `derivedFrom = reference(src)`. Reading one level would lose the form for
 * every concept that was not also stamped with it on save. Bounded and
 * cycle-safe, because `derivedFrom` is data and can point anywhere.
 *
 * A bare id (no `Type/` prefix) is read as a response id, which is what the
 * old single-level reads did.
 */
export function derivedResponseIds(resource: DerivedFromNode, observations: ReadonlyArray<DerivedFromNode>): string[] {
  const ids: string[] = []
  const seen = new Set<string>()
  const walk = (node: DerivedFromNode, depth: number) => {
    for (const ref of node.derivedFrom ?? []) {
      const value = ref.reference
      if (!value || seen.has(value)) continue
      seen.add(value)
      if (value.startsWith('QuestionnaireResponse/')) ids.push(value.slice('QuestionnaireResponse/'.length))
      else if (!value.includes('/')) ids.push(value)
      else if (value.startsWith('Observation/') && depth < 3) {
        const next = observations.find(o => o.id === value.slice('Observation/'.length))
        if (next) walk(next, depth + 1)
      }
    }
  }
  walk(resource, 0)
  return ids
}

/**
 * The record a resource sits in — what `stageForArtifact` follows `derivedFrom`
 * through. A `PatientSlice` is one, and so is `PatientArtifacts`.
 */
export interface StageContext {
  responses: ReadonlyArray<StoredResponseLike>
  observations?: ReadonlyArray<DerivedFromNode>
}

/**
 * Resolve the pathway stage for ANY FHIR resource. Resolution order:
 *  1. `meta.tag` against the SPiER pathway-stage CodeSystem — the universal
 *     channel that works on Communication / Appointment / Observation /
 *     MeasureReport / etc. without each type needing bespoke handling.
 *  2. `category.coding` against the same CodeSystem — the CarePlan mechanism
 *     introduced by PR #48 (placeholder CarePlans for stages 4-7).
 *  3. QuestionnaireResponse → its source Questionnaire's tool → stageId.
 *  4. `meta.profile` against CAREPLAN_PROFILE_STAGES — tool-emitted CarePlans
 *     carry their profile canonical but no stage tag. Replaced the id-substring
 *     regex in #263 phase 5.
 *  5. Given the record it sits in: `derivedFrom` back to the response it came
 *     from, through any intermediate Observation, and that response's stage.
 *
 * ⚠️ **One resolver, and the record is how callers get the same reach.** Step 5
 * used to be a second function in the measure engine (`observationStage`),
 * which the evaluator also called, while the chart grouped artifacts with this
 * one — so a derived Observation carrying no stage tag counted as a screen in
 * the measures and the evaluator and appeared under no stage on the chart.
 * Every caller that has the record now passes it.
 */
export function stageForArtifact(
  resource: FhirResourceLike | undefined,
  context?: StageContext,
): string | undefined {
  if (!resource) return undefined
  const own = ownStage(resource)
  if (own || !context) return own
  for (const id of derivedResponseIds(resource, context.observations ?? [])) {
    const stored = context.responses.find(r => r.id === id)
    const stage = stored ? ownStage(stored.resource) : undefined
    if (stage) return stage
  }
  return undefined
}

/** Steps 1–4: what the resource says about itself. */
function ownStage(resource: FhirResourceLike): string | undefined {

  const fromTag = stageFromCodings(resource.meta?.tag)
  if (fromTag) return fromTag

  const fromCategory = stageFromCodings(categoryCodings(resource.category))
  if (fromCategory) return fromCategory

  if (resource.resourceType === 'QuestionnaireResponse') {
    const fromQr = stageForResponse(resource)
    if (fromQr) return fromQr
  }

  for (const profile of resource.meta?.profile ?? []) {
    const stage = CAREPLAN_PROFILE_STAGES[profile as CarePlanProfileUrl]
    if (stage) return stage
  }

  return undefined
}

interface DerivedPathway {
  statuses: Record<string, StageStatus>
  activeStageId: string | null
  maxCompletedIndex: number
}

export interface StoredResponseLike {
  resource: QuestionnaireResponseLike
  /**
   * Wrapper-level display metadata from `StoredResponse`. Optional because stage
   * resolution never needs them — but the walkthrough reference index does, and
   * casting them back in at every read site would be worse than declaring them.
   */
  id?: string
  questionnaireName?: string
}

/**
 * A patient's stage-bearing artifacts. `responses` wrap their FHIR resource in
 * `.resource` (display metadata lives alongside); the other kinds are the FHIR
 * resources directly. All optional kinds default to empty so callers can pass a
 * partial set.
 */
export interface PatientArtifacts {
  responses: StoredResponseLike[]
  carePlans?: FhirResourceLike[]
  observations?: FhirResourceLike[]
  communications?: FhirResourceLike[]
  /**
   * Stage-5/6 workflow artifacts that stage themselves through `meta.tag` —
   * DocumentReference (discharge packet), ServiceRequest (referral),
   * Appointment (follow-up visit), Consent (sharing status).
   *
   * Deliberately ONE untyped bucket rather than a named field per resource
   * type: staging and grouping read nothing type-specific (just the stage tag),
   * so a named field per type would mean the same four-site surgery again for
   * every resource a later stage introduces.
   *
   * The Stage-7 episode/flag/task set is intentionally NOT routed here. Those
   * have their own surfaces (the recorders plus the registry work-queue rollup),
   * and staging them would mark every earlier stage complete the moment an
   * episode opens — an episode can legitimately be opened straight off a
   * positive screen, before any handoff has happened.
   */
  workflowArtifacts?: FhirResourceLike[]
}

function everyResource(artifacts: PatientArtifacts): FhirResourceLike[] {
  return [
    ...(artifacts.responses ?? []).map((r) => r.resource as FhirResourceLike),
    ...(artifacts.carePlans ?? []),
    ...(artifacts.observations ?? []),
    ...(artifacts.communications ?? []),
    ...(artifacts.workflowArtifacts ?? []),
  ]
}

export function derivePathwayStatus(artifacts: PatientArtifacts): DerivedPathway {
  const directlyTouched = new Set<string>()
  const resources = everyResource(artifacts)
  const withdrawn = withdrawnIn(resources)
  for (const resource of resources) {
    // A stage is not reached by a record that was taken back, or never happened.
    if (!isStanding(resource) || withdrawn(resource)) continue
    const stage = stageForArtifact(resource, artifacts)
    if (stage) directlyTouched.add(stage)
  }

  const stageIndex = (id: string) => STAGES.findIndex((s) => s.id === id)
  const maxCompletedIndex = Array.from(directlyTouched)
    .map(stageIndex)
    .reduce((a, b) => Math.max(a, b), -1)

  const statuses: Record<string, StageStatus> = {}
  let activeStageId: string | null = null
  for (let i = 0; i < STAGES.length; i++) {
    const stage = STAGES[i]
    if (i <= maxCompletedIndex) {
      statuses[stage.id] = 'complete'
    } else if (i === maxCompletedIndex + 1) {
      statuses[stage.id] = 'active'
      activeStageId = stage.id
    } else {
      statuses[stage.id] = 'not-started'
    }
  }

  return { statuses, activeStageId, maxCompletedIndex }
}

/**
 * Group a patient's artifacts by the pathway stage they belong to.
 * Returns one entry per stage, in pathway order, including stages with no
 * artifacts (caller can decide whether to render the empty section). Buckets
 * are kept per-kind so the chart can render type-specific cards.
 */
export interface StageArtifacts {
  stageId: string
  responses: StoredResponseLike[]
  carePlans: FhirResourceLike[]
  observations: FhirResourceLike[]
  communications: FhirResourceLike[]
  workflowArtifacts: FhirResourceLike[]
}

export function groupArtifactsByStage(artifacts: PatientArtifacts): StageArtifacts[] {
  const {
    responses = [],
    carePlans = [],
    observations = [],
    communications = [],
    workflowArtifacts = [],
  } = artifacts
  const at = (resource: FhirResourceLike) => stageForArtifact(resource, artifacts)
  return STAGES.map((stage) => ({
    stageId: stage.id,
    responses: responses.filter((r) => at(r.resource as FhirResourceLike) === stage.id),
    carePlans: carePlans.filter((cp) => at(cp) === stage.id),
    observations: observations.filter((o) => at(o) === stage.id),
    communications: communications.filter((c) => at(c) === stage.id),
    workflowArtifacts: workflowArtifacts.filter((w) => at(w) === stage.id),
  }))
}

