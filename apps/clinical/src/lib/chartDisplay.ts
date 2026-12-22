/**
 * Display helpers for the FHIR resources the patient chart renders — naming,
 * dating and counting. Pure and React-free; the components that use them live
 * in components/ChartArtifacts.tsx.
 */
import { bestArtifactDate } from '@spier/core/lib/artifactDate'
import { displayFor } from '@spier/core/lib/codedOption'
import { isRetracted } from '@spier/core/lib/standing'
import { RISK_TIERS } from '@spier/core/lib/riskEpisode'
import { tierForCodings } from '@spier/core/lib/conceptCrosswalk'
import { CONCEPT_DOMAIN_SYSTEM } from '@spier/core/lib/conceptDomain'
import { toolForResponse } from '@spier/core/lib/patientPathway'
import type {
  FhirResourceLike,
  StoredResponseLike,
} from '@spier/core/lib/patientPathway'
import type { CodeableConcept } from '@spier/core/types/fhir'

// The chart renders stored FHIR resources that arrive (via patientPathway) as
// loose FhirResourceLike — typed only for stage resolution. This is the set of
// extra fields the rendering reads off them; `_savedAt` is SPiER's client-side
// capture stamp (demo only, no server persistence).
export interface RenderableResource {
  id?: string
  status?: string
  code?: CodeableConcept
  effectiveDateTime?: string
  valueInteger?: number
  valueQuantity?: { value?: number }
  reasonCode?: CodeableConcept[]
  category?: CodeableConcept[]
  sent?: string
  // CarePlan's record-time field; the fixtures carry it instead of `_savedAt`,
  // which only a runtime save stamps.
  created?: string
  _savedAt?: string
}

// Short labels for the per-stage score chip — full LOINC/SNOMED display names
// are too long to read inline.
const SCORE_CHIP_LABELS: Record<string, string> = {
  '44261-6': 'PHQ-9 total',
  '44260-8': 'PHQ-9 item 9',
  '225337009': 'SBQ-R total',
}

/**
 * The clinical score(s) a set of Observations carry, e.g. "PHQ-9 total: 14".
 *
 * ⚠️ **No longer the collapsed stage's readout** — see `stageRecordRows` at the
 * foot of this file, which answers with an instrument, an outcome and a date
 * instead. What is left of this is `artifactLabel`'s last-resort name for an
 * Observation whose code says nothing, which is a different job: one resource,
 * no date, and a caller that has already failed to name it twice.
 */
function scoreSummaryOf(observations: FhirResourceLike[]): string {
  return observations
    .map(rawObs => {
      const o = rawObs as RenderableResource
      const value = o.valueInteger ?? o.valueQuantity?.value
      if (value === undefined || value === null) return null
      // Full LOINC display names are long and clutter the chip — prefer a short
      // label for known scored codes, falling back to the resource's own text.
      const code = o.code?.coding?.[0]?.code
      const label =
        (code && SCORE_CHIP_LABELS[code]) || o.code?.text || o.code?.coding?.[0]?.display || 'Score'
      return `${label}: ${value}`
    })
    .filter(Boolean)
    .join(' · ')
}

// CarePlan display name: the resource's own title when present (scenario and
// foreign-EHR plans carry one), else the legacy id-convention fallbacks for
// tool-emitted plans that predate titles.
export function carePlanDisplayName(cp: RenderableResource & { title?: unknown }): string {
  if (typeof cp.title === 'string' && cp.title) return cp.title
  if (cp.id?.includes('stanley-brown')) return 'Stanley-Brown Safety Plan'
  if (cp.id?.includes('cams-stabilization')) return 'CAMS Stabilization Plan'
  if (cp.id?.includes('cams-therapeutic')) return 'CAMS Therapeutic Worksheet'
  return 'Care plan'
}

/**
 * A FHIR lifecycle code in the word a clinician uses for it.
 *
 * ⚠️ **The state is kept and only its SPELLING changes**, which is the whole
 * judgement here (clinical-app audit §1.9). "A referral that has completed and
 * one still outstanding are the same resource at two points", so dropping the
 * state with the resource type would have cost the chart the tracking Stage 5
 * exists to demonstrate; printing `active` / `revoked` / `noshow` at a
 * clinician is printing the wire's enum at someone who never sees the wire.
 *
 * One map across every type on purpose: the codes that collide across resource
 * types (`active`, `completed`, `cancelled`, `draft`) mean the same thing to a
 * reader wherever they appear, and a per-type map would have been four chances
 * to say it four ways. A code not listed renders as nothing rather than as
 * itself — an unknown lifecycle word is exactly the case this exists to stop.
 */
const LIFECYCLE_WORD: Record<string, string> = {
  active: 'Active',
  'on-hold': 'On hold',
  onhold: 'On hold',
  draft: 'Draft',
  'in-progress': 'In progress',
  preparation: 'Being prepared',
  completed: 'Completed',
  finished: 'Completed',
  fulfilled: 'Attended',
  booked: 'Booked',
  pending: 'Awaiting confirmation',
  proposed: 'Proposed',
  waitlist: 'On the waiting list',
  arrived: 'Arrived',
  noshow: 'Did not attend',
  'not-done': 'Not done',
  cancelled: 'Cancelled',
  revoked: 'Withdrawn',
  stopped: 'Stopped',
  'entered-in-error': 'Entered in error',
  current: 'Current',
  superseded: 'Superseded',
  inactive: 'Inactive',
}

/** The clinician's word for a lifecycle code, or null when there is none. */
export function lifecycleWord(status: string | undefined): string | null {
  return status ? (LIFECYCLE_WORD[status] ?? null) : null
}

/**
 * The word that marks a record no longer to be relied on, or null. A withdrawn
 * result stays on the chart, and a row naming it with nothing beside it reads
 * as a live one.
 */
export function withdrawnWord(resource: FhirResourceLike): string | null {
  if (!isRetracted(resource)) return null
  // A document is `current` and withdrawn at once: its content says so separately.
  return resource.docStatus === 'entered-in-error' ? 'Entered in error' : lifecycleWord(String(resource.status))
}

/**
 * Name, state and date for a Stage-5 workflow artifact. These types describe
 * themselves through different elements (a packet's attachment title, a
 * referral's code, an appointment's description), and the lifecycle state
 * matters as much as the name — see `lifecycleWord` above.
 *
 * ⚠️ **It returned an `icon` and a `meta` string until 2026-09-21** and the
 * meta led with the resource type (`ServiceRequest · active`). The caller
 * assembles the line now, from parts that are each a clinical fact.
 */
export function workflowArtifactDisplay(resource: FhirResourceLike): {
  name: string
  state: string | null
  when: string | null
} {
  const r = resource as RenderableResource & {
    type?: { text?: string }
    content?: { attachment?: { title?: string } }[]
    description?: string
    start?: string
    date?: string
    dateTime?: string
    authoredOn?: string
    performer?: { display?: string }[]
    performedDateTime?: string
    provision?: { type?: string }
  }
  const on = (iso?: string) => (iso ? new Date(iso).toLocaleDateString() : null)
  switch (resource.resourceType) {
    case 'DocumentReference':
      return {
        name: r.content?.[0]?.attachment?.title ?? r.type?.text ?? 'Discharge safety packet',
        state: lifecycleWord(r.status ?? 'current'),
        when: on(r.date ?? r._savedAt),
      }
    case 'ServiceRequest':
      return {
        name: r.code?.text ?? 'Suicide-safety referral',
        // The receiving service is the fact that makes two open referrals
        // tell apart, so it travels with the state rather than being dropped.
        state: [
          lifecycleWord(r.status ?? 'active'),
          r.performer?.[0]?.display ? `to ${r.performer[0].display}` : null,
        ]
          .filter(Boolean)
          .join(' \u00b7 '),
        when: on(r.authoredOn ?? r._savedAt),
      }
    case 'Appointment':
      return {
        name: r.description ?? 'Follow-up appointment',
        state: lifecycleWord(r.status ?? 'booked'),
        when: on(r.start ?? r._savedAt),
      }
    case 'Procedure':
      return {
        name: r.code?.text ?? r.code?.coding?.[0]?.display ?? 'Safety procedure',
        state: lifecycleWord(r.status ?? 'completed'),
        when: on(r.performedDateTime ?? r._savedAt),
      }
    case 'Consent':
      return {
        name:
          r.provision?.type === 'deny'
            ? 'Information sharing declined'
            : 'Information sharing permitted',
        state: lifecycleWord(r.status ?? 'active'),
        when: on(r.dateTime ?? r._savedAt),
      }
    default:
      // ⚠️ No resource type as the fallback NAME, which is what this was. A
      // clinician meeting a row SPiER has no words for is better served by an
      // honest "something was recorded" than by the wire's noun for it.
      return {
        name: 'Recorded in this chart',
        state: null,
        when: on(r.created ?? r._savedAt),
      }
  }
}

export interface ArtifactBuckets {
  responses: StoredResponseLike[]
  carePlans: FhirResourceLike[]
  observations: FhirResourceLike[]
  communications: FhirResourceLike[]
  workflowArtifacts: FhirResourceLike[]
}

export function artifactCount(b: ArtifactBuckets): number {
  return (
    b.responses.length +
    b.carePlans.length +
    b.observations.length +
    b.communications.length +
    b.workflowArtifacts.length
  )
}


/**
 * A human label for one artifact, whatever its type.
 *
 * `workflowArtifactDisplay` has no `Observation` or `Communication` case and its
 * default returns the bare resourceType, which reads as "Observation ·
 * Observation" in the walkthrough list. Handled here rather than by widening that
 * function, which other chart surfaces already depend on.
 */
export function artifactLabel(resource: FhirResourceLike): string {
  const r = resource as RenderableResource & {
    category?: CodeableConcept[]
    reasonCode?: CodeableConcept[]
  }
  if (resource.resourceType === 'CarePlan') {
    return carePlanDisplayName(resource as RenderableResource & { title?: unknown })
  }
  if (resource.resourceType === 'QuestionnaireResponse') {
    // The StoredResponse wrapper carries `questionnaireName`, but a bare resource
    // does not — so resolve the instrument from its own canonical instead.
    return toolForResponse(resource)?.name ?? 'Completed form'
  }
  if (resource.resourceType === 'Observation') {
    return (
      r.code?.text ??
      r.code?.coding?.[0]?.display ??
      scoreSummaryOf([resource]) ??
      'Recorded result'
    )
  }
  // Flags, re-attempt tasks and the elopement encounter reach this function
  // through *What's on file*, which lists every bucket the episode grouping
  // reads (patient-013 and patient-014 carry all three). Without these cases
  // the default would name the row after its resource type, which is the thing
  // this surface exists not to do.
  if (resource.resourceType === 'Flag') {
    return r.code?.text ?? r.code?.coding?.[0]?.display ?? 'Chart alert'
  }
  if (resource.resourceType === 'Task') {
    // `code` is the short name of the work; `description` is the full
    // instruction and runs to a sentence or more, which reads badly as a chip.
    const t = resource as RenderableResource & { description?: unknown }
    if (r.code?.text) return r.code.text
    return typeof t.description === 'string' ? t.description : 'Follow-up task'
  }
  if (resource.resourceType === 'Encounter') {
    const e = resource as RenderableResource & { class?: { display?: string } }
    return e.class?.display ? `${e.class.display} contact` : 'Contact'
  }
  if (resource.resourceType === 'Condition') {
    // A recorded problem's own words — for a CAMS driver, the patient's
    // description of what is driving the risk.
    return r.code?.text ?? r.code?.coding?.[0]?.display ?? 'Problem'
  }
  if (resource.resourceType === 'Communication') {
    // The first category with prose; the #262 concept-domain category is coded
    // only, so it is skipped rather than shown as the name.
    return (
      r.category?.find((c) => c?.text)?.text ??
      r.reasonCode?.find((c) => c?.text)?.text ??
      'Contact with the patient'
    )
  }
  return workflowArtifactDisplay(resource).name
}

/**
 * What kind of problem this is, in the form's own words — for a CAMS driver,
 * "Suicide Driver · Direct Driver".
 *
 * The concept-domain category every SPiER resource carries is left out: it is
 * coded only (`check:jargon`'s concern aside, it would read the same on every
 * problem), so a category with no display contributes nothing.
 */
export function problemKind(resource: FhirResourceLike): string | null {
  const categories = (resource as { category?: CodeableConcept[] }).category ?? []
  const words = categories
    .filter(c => !c.coding?.some(coding => coding.system === CONCEPT_DOMAIN_SYSTEM))
    .map(c => c.text ?? c.coding?.find(coding => coding.display)?.display)
    .filter((w): w is string => Boolean(w))
  return words.length > 0 ? words.join(' · ') : null
}

/** A problem's clinical status — `active`, `resolved` — in the chart's words. */
export function problemState(resource: FhirResourceLike): string | null {
  const status = (resource as { clinicalStatus?: CodeableConcept }).clinicalStatus?.coding?.[0]?.code
  if (status === 'resolved' || status === 'remission') return 'Resolved'
  return lifecycleWord(status)
}

/* ---------- The collapsed stage's readout ---------- */

/**
 * One line per thing recorded at a stage: what was used, what it said, when.
 *
 * ⚠️ **This replaces a run-on score chip** — `scoreSummaryOf` joined every
 * value at a stage into `PHQ-9 total: 9 · PHQ-9 item 9: 1`, which answers "what
 * numbers are here" and not the question a clinician scanning a passed stage is
 * actually holding: *which instrument, what did it say, and how old is it*. A
 * score with no date is the one of those three that can mislead on its own.
 *
 * An Observation already IS those three facts, so it maps to a row directly.
 * Everything else at the stage — a safety plan, a referral, a packet — is named
 * with its lifecycle state in the outcome column, because "Referral · Active"
 * and "Referral · Completed" are the distinction that column exists to carry.
 *
 * ⚠️ The date is `bestArtifactDate`, the one date helper (`check:dupes` fails a
 * second field-precedence list), and it is the CLINICAL date where the resource
 * has one — not the save stamp.
 */
export interface StageRecordRow {
  /** The instrument or artifact, in the clinician's words. */
  tool: string
  /** What it said: the score, the coded result, or the lifecycle state. */
  outcome: string
  /** Locale date, or an empty string when the resource carries none. */
  when: string
}

/** `PHQ-9 total` is the score's name; `PHQ-9` is the instrument's. */
function instrumentOf(label: string): string {
  return label.endsWith(' total') ? label.slice(0, -' total'.length) : label
}

function observationRow(resource: FhirResourceLike): StageRecordRow | null {
  const o = resource as RenderableResource & {
    valueCodeableConcept?: CodeableConcept
  }
  const code = o.code?.coding?.[0]?.code
  const label =
    (code && SCORE_CHIP_LABELS[code]) || o.code?.text || o.code?.coding?.[0]?.display || 'Result'

  const value = o.valueInteger ?? o.valueQuantity?.value
  // A value that crosswalks to the harmonized tier is named by the tier's own
  // display rather than by the instrument's word for it — the whole point of the
  // concept layer is that one vocabulary reads across instruments.
  const tier = tierForCodings(o.valueCodeableConcept?.coding)
  const coded =
    o.valueCodeableConcept?.text ??
    o.valueCodeableConcept?.coding?.[0]?.display ??
    (tier === undefined ? undefined : displayFor(RISK_TIERS, tier))

  const outcome = [value === undefined || value === null ? null : String(value), coded]
    .filter(Boolean)
    .join(', ')
  if (!outcome) return null

  const iso = bestArtifactDate(resource)
  return {
    tool: instrumentOf(label),
    outcome,
    when: iso ? new Date(iso).toLocaleDateString() : '',
  }
}

export function stageRecordRows(buckets: ArtifactBuckets): StageRecordRow[] {
  const rows = buckets.observations.map(observationRow).filter((r): r is StageRecordRow => r !== null)

  // Stages that record an ACT rather than a measurement — a safety plan, a
  // handoff, a follow-up — carry no Observation, and a stage that shows nothing
  // when it holds a completed safety plan is the collapsed row at its least
  // useful. Same three columns; the state is the outcome.
  for (const resource of [...buckets.carePlans, ...buckets.workflowArtifacts]) {
    const iso = bestArtifactDate(resource)
    rows.push({
      tool: artifactLabel(resource),
      outcome: lifecycleWord((resource as RenderableResource).status) ?? '',
      when: iso ? new Date(iso).toLocaleDateString() : '',
    })
  }
  return rows
}
