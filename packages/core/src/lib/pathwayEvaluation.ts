/**
 * What the published pathway owes this patient, read off the record.
 *
 * ── What this replaces ──────────────────────────────────────
 *
 * Until 2026-09-21 the clinical surfaces answered "what do I do for this
 * patient" three times and disagreed twice (clinical-app audit §1.4, §1.5). The
 * chart's first card was *the active stage's lead tool*, which for five of the
 * eight stages is a product default (`PATHWAY_STAGE_DEFAULTS`) rather than
 * anything the published protocol names; beside it sat one card per live risk
 * alert, which nothing ever retired — so a chart whose *Clarify Risk* step was
 * complete, and held the C-SSRS Screener, still said **Start C-SSRS Screener**.
 * The one card the protocol actually obliged at moderate risk, a safety plan,
 * came third.
 *
 * This module is the single answer: **the first step of
 * `PlanDefinition/SPiERSuicideSaferCarePathway` this record has not satisfied.**
 * Decided 2026-09-21 (audit §7, items 1 and 2) — the published pathway and
 * nothing beside it; custom pathways are a later decision, which is why the
 * protocol is a parameter here rather than a hardcoded load.
 *
 * ── Two things it reads that are NOT in the artifact ────────
 *
 * ⚠️ **Priority.** The pathway states the obligations a tier carries; it does
 * not rank them. There is no `action.priority` and no `selectionBehavior`
 * anywhere in it, and FHIR does not make `action` order a ranking. So the
 * ranking below is declared here, from audit §4.5's table and decision §7.2:
 * *the pathway names no formulation step, so the safety plan is primary.* If
 * the protocol ever states a priority, this table should read it instead.
 *
 * ⚠️ **Satisfaction.** "Recorded after the trigger" is the audit's rule, and
 * which artifact kind satisfies which step is a reading of the step's
 * `definitionCanonical` plus the profile that activity emits. Both are stated
 * per obligation below.
 *
 * ── An OPEN clinical question: which tier counts ─────────────
 *
 * ⚠️ **The latest harmonized tier wins, whatever stage recorded it** — and
 * whether that is right is a question for a clinician, not settled here. Since
 * 2026-10-06 every screen writes a concept Observation (PHQ-9 item 9 and the
 * SBQ-R through their published threshold maps, ASQ through its crosswalk), so
 * a NEGATIVE re-screen recorded after a moderate C-SSRS makes the latest tier
 * `no-risk` and the walk below answers "Nothing is due" — the patient leaves
 * the pathway on a screen, and the reassessment clock restarts from it. A
 * negative ASQ did this before the concept layer existed. The alternative put
 * to Brad — screens may raise a tier but only an assessment may lower it — was
 * left for clinical review rather than invented here; his lean was that the
 * latest screen should probably take precedence. Change `tierHistory` and the
 * cadence's `lastAssessment` together if the answer differs.
 *
 * Where results of one instant disagree there is no latest, and the HIGHEST of
 * them is the tier: the rule the reassessment measure publishes.
 *
 * ── The imminent tier leads, and is provisional ─────────────
 *
 * ⚠️ `imminent` has its own published group since 2026-12-22, and its first step
 * — do not leave the patient alone; get an emergency evaluation — leads here
 * whether an assessment or an acute positive SCREEN put the patient at the tier.
 * Until then it borrowed the high group and led with a safety plan, or, after a
 * screen, with another questionnaire. No artifact satisfies the step: SPiER
 * records no emergency evaluation, so only a later tier retires it. Clinical
 * confirmation is owed (docs/decisions/pathway-not-encoded.md).
 *
 * ── And one it deliberately does not answer ─────────────────
 *
 * - **`high-missed-appointment-outreach`** is a published high-risk obligation
 *   and this evaluator never emits it. It is gated on an event — the patient
 *   missed or no-showed a scheduled appointment — that lives in the Stage-5/6
 *   appointment rollup, not in the pathway's own tier condition. Emitting it
 *   unconditionally would tell a clinician to chase a patient who attended.
 *
 * React-free and DOM-free (`npm run check:core-boundary`).
 */
import { toolForActivityDefinition, type Tool } from '../data/catalog'
import { bestArtifactDate, shortDate } from './artifactDate'
import { tierForCodings } from './conceptCrosswalk'
import { conformsTo, instrumentName, timeOf } from './recordQueries'
import { isRiskConcept } from './riskConcept'
import { isPhq9Item9, resultsFromUnscoredResponses } from './unscoredResponses'
import { CRISIS_RESOURCES_PROFILE } from './crisisResources'
import { COUNSELING_PROFILE } from './lethalMeans'
import { loadPathway, type PathwayAction, type PathwayModel } from './pathway'
import { isPositiveScreenConcept } from './positiveScreenTrigger'
import { stageForArtifact, toolForResponse, type FhirResourceLike } from './patientPathway'
import {
  reassessmentStateForTier,
  reassessmentStatusLabel,
  type ReassessmentState,
} from './reassessment'
import { RISK_TIERS, standingEpisodeTier, tierRank } from './riskEpisode'
import { standingRecord } from './standing'
import { displayFor } from './codedOption'
import {
  CARING_CONTACT_SCHEDULE_URL,
  caringContactDue,
  caringContactState,
  caringContactStatusLabel,
  slotName,
  type CaringContactState,
} from './caringContactSchedule'
import { isChartUnread, unreadAmong, unreadWords } from './unreadRecords'
import type { SliceKey } from './dataSource/chartReads'
import type { RiskAlert } from './observationMappers'
import type {
  CarePlanResource,
  CommunicationResource,
  DocumentReferenceResource,
  EpisodeOfCareResource,
  ObservationResource,
  PatientSlice,
  ProcedureResource,
  StoredResponse,
} from '../types/fhir'

/**
 * The lethal-means activity, which the pathway's STAT safety evaluation names
 * in prose rather than as `definitionCanonical`.
 *
 * ⚠️ Not an oversight in the FSH, and not something to "fix" by adding the
 * canonical there: the published step is a three-part evaluation — counsel on
 * lethal means, assess and engage immediate supports, alert the responsible
 * provider — and only the first part has a modeled activity. The FSH says so
 * explicitly, because a `definitionCanonical` would claim the whole step is
 * that one activity. So the step keeps its published title and description, and
 * the launch offered against it is the part SPiER can actually record.
 */
const MEANS_SAFETY_CANONICAL =
  'http://thespierproject.org/fhir/ActivityDefinition/ProvideMeansSafetyCounseling'

/** The reassessment cadence the tier groups reference rather than restate. */
const REASSESSMENT_SCHEDULE_CANONICAL =
  'http://thespierproject.org/fhir/PlanDefinition/SPiERReassessmentSchedule'

const CRISIS_RESOURCES_CANONICAL =
  'http://thespierproject.org/fhir/ActivityDefinition/ShareCrisisResources'

const SAFETY_PLAN_CANONICAL =
  'http://thespierproject.org/fhir/ActivityDefinition/AdministerStanleyBrown'

/**
 * The activity each caring contact in the schedule is — the step itself names
 * the schedule, as the tier groups name the reassessment schedule, so the
 * launch comes from here the way the reassessment's comes from the assess step.
 */
const SEND_CARING_CONTACT_CANONICAL =
  'http://thespierproject.org/fhir/ActivityDefinition/SendCaringContact'

/** The step that leads at imminent risk. Named by id: it has no activity to name it by. */
const EMERGENCY_EVALUATION_ACTION = 'imminent-emergency-evaluation'

/** What a step asks the clinician to do. */
export type ObligationKind =
  | 'screen'
  | 'assess'
  | 'emergency-evaluation'
  | 'safety-plan'
  | 'crisis-resources'
  | 'stat-safety-evaluation'
  | 'direct-question'
  | 'reassess'
  | 'caring-contact'

/**
 * How pressing the obligation is, in the record's terms rather than a
 * renderer's. `cdsHooks/cards.ts` maps these onto CDS Hooks indicators; keeping
 * the vocabulary out of `packages/core`'s domain layer is why this is not just
 * `CdsIndicator`.
 */
export type ObligationUrgency = 'routine' | 'elevated' | 'urgent'

export interface ObligationTool {
  id: string
  /** The launch button's words, from the tool's own launch action. */
  label: string
  /** In-app router path. */
  path: string
}

export interface PathwayObligation {
  kind: ObligationKind
  /** The published action this realizes — `action.id` in the PlanDefinition. */
  actionId: string
  /** The pathway stage the step sits at, for grouping on the chart. */
  stageId: string
  /** The act, in the clinician's words. */
  title: string
  /**
   * The published step's own description — what the protocol says the act is.
   * Carried for the "Why this?" page and for the cards that have no button of
   * their own; a card with a launch does not repeat it.
   */
  description: string
  /** Why it is due now, as the trigger reads on the chart. */
  reason: string
  urgency: ObligationUrgency
  /** The tool that records it, when one does. */
  tool: ObligationTool | null
  /**
   * A standing instruction rather than an artifact to produce — "ask the direct
   * question at every contact". It is always listed and is never the primary,
   * because no record can retire it and a card that can never be completed
   * would sit at the top of the chart forever.
   */
  standing: boolean
  /** Records that would say this is already done, and could not be read. */
  unread: SliceKey[]
}

export interface PathwayEvaluation {
  /** The one thing to do now, or null when nothing is due. */
  primary: PathwayObligation | null
  /** The rest of what the tier owes, in the order the pathway's table states. */
  alsoDue: PathwayObligation[]
  /** One sentence in the clinician's words: why this, or why nothing. */
  reason: string
  /** The harmonized tier the record carries, or null. */
  tier: { code: string; display: string; recordedOn?: string } | null
  /** The cadence state, once a tier is on record. */
  reassessment: ReassessmentState | null
  /**
   * Where the post-transition caring-contact series stands. Read off the
   * record whatever the tier, because a series follows a transition rather
   * than a tier — `no-transition` for a patient who has not had one.
   */
  caringContacts: CaringContactState
  /**
   * Whether anything on this record answers "has this patient been screened".
   *
   * ⚠️ **"Not screened" and "screened, nothing found" are different facts and
   * must not render as one word.** `riskLabel.ts` has said so for as long as
   * the identity strip has existed — *a chart that has never been screened
   * must not read as cleared* — and the caseload had no way to tell them apart,
   * because its risk level came from `highestRiskLevel([])`, which is `none`.
   * The evaluator is the one place that already knows: it is the same question
   * as "does the protocol's first row apply".
   */
  screened: boolean
  /**
   * Records that could not be read and could add something to this answer. With
   * nothing in `primary`, "nothing is due" is then only true of what was read.
   */
  unread: SliceKey[]
}

/** The slice of a chart this evaluator reads. Every bucket is optional. */
export interface PathwayRecord {
  responses?: StoredResponse[]
  observations?: ObservationResource[]
  carePlans?: CarePlanResource[]
  communications?: CommunicationResource[]
  procedures?: ProcedureResource[]
  episodes?: EpisodeOfCareResource[]
  /** Discharge safety packets are one of the two records that mark a care transition. */
  documentReferences?: DocumentReferenceResource[]
  riskAlerts?: RiskAlert[]
  /** Which of these the EHR would not hand over. An empty bucket named here is not "none". */
  unread?: readonly SliceKey[]
}

export interface EvaluatePathwayOptions {
  /**
   * The protocol to evaluate against. Defaults to the published pathway, which
   * is the only one SPiER ships today — a parameter so that a second published
   * protocol is a call site, not a rewrite (audit §7 item 2).
   */
  pathway?: PathwayModel
  now?: Date
}

/* ─── Reading the record ────────────────────────────────────── */

/**
 * The record as the walk reads it: what is stored, plus the results of any form
 * that is on file without them (`unscoredResponses.ts`), less anything that has
 * been withdrawn (`standing.ts`).
 *
 * ⚠️ **In that order.** A retracted result has to be seen beside its form, or
 * the form looks unscored and its answers bring back the result just retracted.
 */
export function recordAsRead(record: PathwayRecord): PatientSlice {
  const responses = record.responses ?? []
  const stored = record.observations ?? []
  return standingRecord({
    responses,
    observations: [...stored, ...resultsFromUnscoredResponses(responses, stored)],
    carePlans: record.carePlans ?? [],
    riskAlerts: record.riskAlerts ?? [],
    communications: record.communications ?? [],
    procedures: record.procedures ?? [],
    episodes: record.episodes ?? [],
    documentReferences: record.documentReferences ?? [],
  })
}

/** Resources at a stage, newest last, each paired with its parsed date. */
interface Dated<T> {
  resource: T
  date: string
  at: number
}

/**
 * Oldest first. Records of one instant are put in a fixed order, because FHIR
 * search promises none and the last one is what the card names.
 */
function byTime(a: { at: number; resource: FhirResourceLike }, b: { at: number; resource: FhirResourceLike }): number {
  const ref = (r: FhirResourceLike) => `${r.resourceType}/${r.id ?? ''}`
  // Compared, not subtracted: two undated records are both -Infinity.
  if (a.at !== b.at) return a.at < b.at ? -1 : 1
  return ref(b.resource).localeCompare(ref(a.resource))
}

function dated<T extends FhirResourceLike>(resources: T[]): Dated<T>[] {
  return resources
    .map(resource => {
      const date = bestArtifactDate(resource)
      return { resource, date: date ?? '', at: timeOf(date) }
    })
    .filter(d => Number.isFinite(d.at))
    .sort(byTime)
}

/** Every artifact that counts as a screen: a Stage-1 response or result. */
function screenArtifacts(slice: PatientSlice): Dated<FhirResourceLike>[] {
  const responses = slice.responses
    .filter(r => toolForResponse(r.resource)?.stageId === 'identify-possible-risk')
    .map(r => r.resource as FhirResourceLike)
  const results = (slice.observations ?? []).filter(
    o => isRiskConcept(o) && stageForArtifact(o, slice) === 'identify-possible-risk',
  )
  return dated([...responses, ...(results as FhirResourceLike[])])
}

/** Every artifact that counts as a clarifying assessment. */
function assessmentArtifacts(slice: PatientSlice): Dated<FhirResourceLike>[] {
  const responses = slice.responses
    .filter(r => toolForResponse(r.resource)?.stageId === 'clarify-risk')
    .map(r => r.resource as FhirResourceLike)
  const results = (slice.observations ?? []).filter(
    o => isRiskConcept(o) && stageForArtifact(o, slice) === 'clarify-risk',
  )
  return dated([...responses, ...(results as FhirResourceLike[])])
}

/**
 * Every screen result that found something, oldest first.
 *
 * The published gate is "item 9 ≥ 1, or a positive screen concept" — never
 * `RiskAlert.level`, which is an instrument's own reading of itself. Both
 * halves are read off the record here. The second half is the Clarify Risk
 * stage's `on-positive-screen` trigger, applied as published by
 * `positiveScreenTrigger.ts` (a risk concept, interpretation POS, tagged with
 * the screening stage); until #629 it was restated here as "tier above no-risk
 * and a screen by stage", which no published artifact said.
 *
 * ⚠️ **Dated, because the gate is a statement about ONE screen.** "A positive
 * screen with no assessment after it" has to compare the assessment against
 * the positive screen itself. This was a boolean over the whole chart, compared
 * against the LATEST screen of any result — so an assessed positive came back
 * to life the moment a negative re-screen became the latest screen, and the
 * card named that negative screen as "positive".
 *
 * An undated positive sorts first (`-Infinity`): any assessment on file answers
 * it, and it is the trigger only when nothing dated is positive. That is the
 * reading the boolean gave it whenever the chart held no dated screen.
 */
function positiveScreens(slice: PatientSlice): Array<{ resource: FhirResourceLike; at: number }> {
  const positives: ObservationResource[] = []
  for (const o of slice.observations ?? []) {
    if (isPhq9Item9(o) && typeof o.valueInteger === 'number' && o.valueInteger >= 1) {
      positives.push(o)
      continue
    }
    if (isPositiveScreenConcept(o)) positives.push(o)
  }
  return positives
    .map(o => {
      const at = timeOf(bestArtifactDate(o))
      return { resource: o, at: Number.isFinite(at) ? at : Number.NEGATIVE_INFINITY }
    })
    .sort(byTime)
}

/** Whether item 9 was answered zero at, or after, the latest screen on file. */
function latestScreenIsNegative(
  slice: PatientSlice,
  latestScreen: Dated<FhirResourceLike> | undefined,
): boolean {
  return dated((slice.observations ?? []).filter(isPhq9Item9)).some(
    o => o.resource.valueInteger === 0 && o.at >= (latestScreen?.at ?? Number.NEGATIVE_INFINITY),
  )
}

/** One harmonized tier on the record, with the Observation that carries it. */
export interface TierPoint {
  code: string
  date: string
  at: number
  observation: ObservationResource
}

/**
 * The tier recorded at each instant, oldest first.
 *
 * ⚠️ **One point per instant, and the highest tier is the one that counts.** One
 * visit can record two tiers at one time, and a server may list them in either
 * order; until 2026-12-23 the last listed won, so the same record could read
 * high risk or low. The losers are dropped rather than sorted below the winner:
 * left in, a lower one would break the run of a tier the patient never left.
 *
 * The problem-list card reads its tier here too, so the two cannot disagree.
 */
export function tierHistory(observations: ObservationResource[] = []): TierPoint[] {
  const points = observations
    .filter(isRiskConcept)
    .map(o => {
      const date = bestArtifactDate(o)
      return {
        code: tierForCodings(o.valueCodeableConcept?.coding),
        date: date ?? '',
        at: timeOf(date),
        observation: o,
      }
    })
    .filter((t): t is TierPoint => !!t.code && Number.isFinite(t.at))
    .sort(
      (a, b) =>
        a.at - b.at ||
        tierRank(a.code) - tierRank(b.code) ||
        byTime({ at: a.at, resource: a.observation }, { at: b.at, resource: b.observation }),
    )
  return points.filter((t, i) => t.at !== points[i + 1]?.at)
}

/* ─── Finding the steps in the protocol ─────────────────────── */

function bail(message: string): never {
  throw new Error(`pathway evaluation: ${message}`)
}

/** The one top-level step coded to this stage, or undefined. */
function stepAtStage(pathway: PathwayModel, stageId: string): PathwayAction | undefined {
  return pathway.steps.find(step => step.stage?.code === stageId)
}

/** The child of `action` whose `definitionCanonical` is `canonical`. */
function childFor(action: PathwayAction | undefined, canonical: string): PathwayAction | undefined {
  return action?.children.find(c => c.definitionCanonical === canonical)
}

/** The tier group the protocol states for this tier code, or undefined. */
function tierGroup(pathway: PathwayModel, tierCode: string): PathwayAction | undefined {
  return pathway.tierBranch.tiers.find(t => t.tier?.code === tierCode)
}

function toolLaunch(tool: Tool | undefined): ObligationTool | null {
  const action = tool?.launchActions[0]
  if (!tool || !action) return null
  return { id: tool.id, label: action.label, path: action.path }
}

/* ─── Building an obligation ────────────────────────────────── */

function obligation(params: {
  kind: ObligationKind
  action: PathwayAction
  /** Overrides the published title where it does not work as a headline. */
  title?: string
  reason: string
  urgency: ObligationUrgency
  tool?: Tool
  standing?: boolean
}): PathwayObligation {
  const { action } = params
  if (!action.stage?.code) {
    bail(`published step "${action.id}" carries no pathway-stage code, so a card for it has nowhere to sit`)
  }
  return {
    kind: params.kind,
    actionId: action.id,
    stageId: action.stage.code,
    title: params.title ?? action.title,
    description: action.description ?? action.title,
    reason: params.reason,
    urgency: params.urgency,
    tool: toolLaunch(params.tool),
    standing: params.standing ?? false,
    unread: [],
  }
}

function urgencyForTier(tierCode: string | null): ObligationUrgency {
  if (tierCode === 'high' || tierCode === 'imminent') return 'urgent'
  if (tierCode === 'moderate') return 'elevated'
  return 'routine'
}

/** "C-SSRS Screener on Sep 3" — the artifact a clinician would point at. */
function artifactPhrase(
  resource: FhirResourceLike | undefined,
  slice: PatientSlice,
  now: Date,
): string | null {
  if (!resource) return null
  const when = shortDate(bestArtifactDate(resource), now)
  const name = instrumentName(resource, slice)
  if (!name) return when
  return when ? `${name} on ${when}` : name
}

/* ─── The walk ──────────────────────────────────────────────── */

/**
 * The first unsatisfied step of the protocol, and what else is owed.
 *
 * The walk is audit §4.5's table, top to bottom: no screen → screen; positive
 * screen with no assessment after it → assess; a negative assessment leaves the
 * pathway; otherwise the tier's obligations in the declared order, and finally
 * the cadence.
 */
export function evaluatePathway(
  record: PathwayRecord,
  options: EvaluatePathwayOptions = {},
): PathwayEvaluation {
  const slice = recordAsRead(record)
  // ⚠️ Stamped HERE, at one exit, rather than on each of the walk's six
  // returns. "Has this patient been screened" is a property of the record and
  // not of which row matched, and threading it through every branch is how one
  // branch ends up saying something different from the others.
  const screened =
    screenArtifacts(slice).length > 0 ||
    assessmentArtifacts(slice).length > 0 ||
    tierHistory(slice.observations).length > 0
  const walked = walkPathway(record, options)
  return withUnread(record, withCaringContacts(record, options, walked, screened))
}

/** An evaluation before the failed reads are accounted for. */
type Unqualified = Omit<PathwayEvaluation, 'unread'>

function withCaringContacts(
  record: PathwayRecord,
  options: EvaluatePathwayOptions,
  walked: Walked,
  screened: boolean,
): Unqualified {
  // Stamped at the same exit, for the same reason: the caring-contact step is
  // triggered by a transition, not reached by the tier walk, so it applies on
  // every row the walk can end on — a patient discharged with no tier on
  // record is still owed the series.
  const caring = evaluateCaringContacts(record, options)
  if (!caring.obligation) return { ...walked, caringContacts: caring.state, screened }
  // After the tier's own acts: those are what the tier obliges now, and a
  // caring contact is low-burden outreach that is due over days, not minutes.
  return walked.primary
    ? { ...walked, alsoDue: [...walked.alsoDue, caring.obligation], caringContacts: caring.state, screened }
    : {
        ...walked,
        primary: caring.obligation,
        reason: caring.obligation.reason,
        caringContacts: caring.state,
        screened,
      }
}

/**
 * Which records say each step has already been done. A step whose record could
 * not be read is still shown (it is the safer of the two mistakes) and says so.
 */
const RETIRED_BY: Partial<Record<ObligationKind, SliceKey[]>> = {
  // The open episode carries a risk level of its own, so one can exist unseen.
  screen: ['episodes'],
  'safety-plan': ['carePlans'],
  'crisis-resources': ['communications'],
  'stat-safety-evaluation': ['procedures'],
  'caring-contact': ['communications', 'documentReferences'],
}

/** Name the failed reads on every step they bear on, and on the answer itself. */
function withUnread(record: PathwayRecord, evaluation: Unqualified): PathwayEvaluation {
  const qualify = (o: PathwayObligation): PathwayObligation => ({
    ...o,
    unread: unreadAmong(record.unread, RETIRED_BY[o.kind] ?? []),
  })
  const { primary, alsoDue, tier, caringContacts } = evaluation

  // ⚠️ Nothing can be concluded from the absence of a record nobody could open,
  // so "screen this patient" and "nothing is due" are both withdrawn. A step that
  // rests on something actually present (a screen just completed) still stands.
  if (isChartUnread(record.unread) && (!primary || primary.kind === 'screen')) {
    return {
      ...evaluation,
      primary: null,
      alsoDue: [],
      reason: 'This patient’s record could not be read from the EHR, so what is due could not be checked.',
      unread: unreadAmong(record.unread, record.unread ?? []),
    }
  }

  // What could hold a step this answer does not list: a care transition that
  // starts the caring contacts, or a risk level only the episode carries.
  const couldAdd: SliceKey[] = [
    ...(tier ? [] : (['episodes'] as const)),
    ...(caringContacts.kind === 'opted-out' || [primary, ...alsoDue].some(o => o?.kind === 'caring-contact')
      ? []
      : (['communications', 'documentReferences'] as const)),
  ]
  return {
    ...evaluation,
    primary: primary && qualify(primary),
    alsoDue: alsoDue.map(qualify),
    unread: unreadAmong(record.unread, couldAdd),
  }
}

/**
 * The sentence for steps that may already be done, or null when every record
 * that would say so was read. Pass the steps the reader is being shown.
 */
export function unreadCaution(steps: ReadonlyArray<PathwayObligation>): string | null {
  const keys = steps.flatMap(o => o.unread)
  if (keys.length === 0) return null
  return `${unreadWords(keys)} could not be read from the EHR, so ${steps.length > 1 ? 'some of this' : 'this'} may already be done.`
}

/** The sentence for an answer of "nothing is due" that rests on a partial record, or null. */
export function incompleteCaution(evaluation: PathwayEvaluation): string | null {
  if (evaluation.primary || evaluation.unread.length === 0 || isChartUnread(evaluation.unread)) return null
  return `${unreadWords(evaluation.unread)} could not be read from the EHR, so something may be due that is not shown here.`
}

/**
 * The post-transition step: the series' state, and a card when a contact is
 * due within the due-soon window.
 *
 * A card only then, not for the whole 30 days — the reassessment obligation
 * makes the same call with its own due-soon threshold. Before that the state
 * is still on the evaluation for the caseload and the "Why this?" page.
 */
function evaluateCaringContacts(
  record: PathwayRecord,
  options: EvaluatePathwayOptions,
): { state: CaringContactState; obligation: PathwayObligation | null } {
  const now = options.now ?? new Date()
  const pathway = options.pathway ?? loadPathway()
  // The record as stored: the schedule reads each contact's status itself,
  // because an opt-out counts on a contact that was not made.
  const state = caringContactState(record, now)
  const action = childFor(stepAtStage(pathway, 'track-follow-up'), CARING_CONTACT_SCHEDULE_URL)
  if (!action || state.kind !== 'scheduled' || !caringContactDue(state)) return { state, obligation: null }
  return {
    state,
    obligation: obligation({
      kind: 'caring-contact',
      action,
      // The published title states the rule; a card headline states the act.
      title: `Send the ${slotName(state.next).toLowerCase()}`,
      reason: `Care transition ${shortDate(state.transitionDate, now)}: ${caringContactStatusLabel(state).toLowerCase()}.`,
      urgency: state.status === 'due-today' || state.missed > 0 ? 'elevated' : 'routine',
      tool: toolForActivityDefinition(SEND_CARING_CONTACT_CANONICAL),
    }),
  }
}

/** What the walk itself decides; the exit stamps the record-wide facts. */
type Walked = Omit<PathwayEvaluation, 'screened' | 'caringContacts' | 'unread'>

function walkPathway(
  record: PathwayRecord,
  options: EvaluatePathwayOptions,
): Walked {
  const now = options.now ?? new Date()
  const pathway = options.pathway ?? loadPathway()
  const slice = recordAsRead(record)

  const screenStep = stepAtStage(pathway, 'identify-possible-risk')
  const assessStep = stepAtStage(pathway, 'clarify-risk')
  if (!screenStep || !assessStep) {
    bail(
      `${pathway.url} states no step at identify-possible-risk and clarify-risk. The screen and the ` +
        'gate are the first two rows of the protocol, so a pathway missing either is a parse that read ' +
        'the wrong thing rather than a patient with nothing to do.',
    )
  }

  const screens = screenArtifacts(slice)
  const assessments = assessmentArtifacts(slice)
  const tiers = tierHistory(slice.observations)
  const latestTier = tiers.at(-1) ?? null
  // Off the record as stored: whether the episode's tier still has a basis is a
  // question about a result the slice may no longer hold.
  const openEpisodeTier = standingEpisodeTier(record)
  // The Observation wins over the episode's extension: the extension is
  // documented as a denormalized cache of the latest concept Observation, so
  // where both exist the Observation is the fresher of the two.
  const tierCode = latestTier?.code ?? openEpisodeTier ?? null
  const tier = tierCode
    ? {
        code: tierCode,
        display: displayFor(RISK_TIERS, tierCode),
        ...(latestTier?.date ? { recordedOn: latestTier.date } : {}),
      }
    : null

  /* Row 1 — a positive screen with no assessment after it.
   *
   * ⚠️ **Checked BEFORE "nothing on file", not after.** A foreign EHR's PHQ-9
   * arrives under its own canonical, so the tool catalog cannot recognize the
   * response and it counts as no screen at all — but the fallback dispatcher
   * still derives an item-9 Observation from it, and the published gate is on
   * that item, not on whether SPiER recognized the form. Asking a patient with
   * a positive item 9 to be screened is the exact defect this evaluator exists
   * to stop, so the positive gate is read first.
   */
  const latestScreen = screens.at(-1)
  const latestPositive = positiveScreens(slice).at(-1)
  if (latestPositive && !assessments.some(a => a.at >= latestPositive.at)) {
    const realization = assessStep.children.find(c => !!c.definitionCanonical)
    const trigger = artifactPhrase(latestPositive.resource, slice, now)
    const reason = trigger ? `${trigger}: positive screen.` : 'A screen on this chart was positive.'
    const assess = obligation({
      kind: 'assess',
      action: assessStep,
      reason,
      // A screen that already crosswalks to a high or imminent tier is not a
      // routine "please assess": the urgency the screen found travels with
      // the step it triggers.
      urgency: tierCode ? urgencyForTier(tierCode) : 'elevated',
      tool: toolForActivityDefinition(realization?.definitionCanonical),
    })
    // An acute positive screen crosswalks to imminent, and a patient at imminent
    // risk is kept safe before being asked another questionnaire.
    const emergency = tier ? emergencyEvaluation(pathway, tier, reason.replace(/\.$/, ', imminent risk.')) : null
    return emergency ? one(emergency, [assess], tier, null) : one(assess, [], tier, null)
  }

  /* Row 2 — nothing on file at all. */
  if (screens.length === 0 && assessments.length === 0 && tiers.length === 0) {
    const realization = screenStep.children.find(c => !!c.definitionCanonical)
    return one(
      obligation({
        kind: 'screen',
        action: screenStep,
        reason: 'No suicide-risk screen on file.',
        urgency: 'routine',
        tool: toolForActivityDefinition(realization?.definitionCanonical),
      }),
      [],
      tier,
      null,
    )
  }

  /* Row 2b — screened or assessed, but nothing records a suicide-risk level.
   *
   * ⚠️ **Not the same as a negative assessment, and saying so matters.** The
   * tier branch is the whole rest of the protocol and it is gated on the
   * harmonized concept; an assessment whose result carries no tier leaves the
   * pathway unable to say what is owed. Falling through to the row below would
   * print "no risk identified" about a patient nobody said that about. The demo
   * reaches this today: the CAMS Section A mapper records its overall risk as a
   * bare integer on LOINC 93374-7, so the published CAMS crosswalk — which is
   * keyed on a coded rating — has nothing to translate.
   *
   * ⚠️ **A screen needs a stated negative too** (2026-12-22). This row covered
   * assessments only, so a screen on file with no result at all — abandoned, or
   * retracted — was reported as "no risk identified". The one screen that is
   * negative without a level is another system's PHQ-9 with item 9 at zero.
   */
  if (!tierCode && (assessments.length > 0 || !latestScreenIsNegative(slice, latestScreen))) {
    const phrase = artifactPhrase(assessments.at(-1)?.resource ?? latestScreen?.resource, slice, now)
    return {
      primary: null,
      alsoDue: [],
      reason:
        `${phrase ? `${phrase} is on file, but it` : 'What is on file'} records no suicide-risk ` +
        'level, so the pathway cannot say what is owed.',
      tier,
      reassessment: null,
    }
  }

  /* Row 3 — the patient does not enter the pathway. */
  if (!tierCode || tierCode === 'no-risk') {
    const phrase = artifactPhrase(assessments.at(-1)?.resource ?? latestScreen?.resource, slice, now)
    return {
      primary: null,
      alsoDue: [],
      reason: phrase
        ? `Nothing is due. ${phrase}: no risk identified. Re-screen at the next depression screen.`
        : 'Nothing is due. No risk identified. Re-screen at the next depression screen.',
      tier,
      reassessment: null,
    }
  }

  /* Rows 4–6 — the tier's obligations. `tier` is non-null here: the row above
   * returned for every record that carries no tier or a `no-risk` one. */
  if (!tier) return { primary: null, alsoDue: [], reason: 'Nothing is due.', tier: null, reassessment: null }
  return evaluateTier({ pathway, slice, tier, tiers, now })
}

function one(
  primary: PathwayObligation,
  alsoDue: PathwayObligation[],
  tier: PathwayEvaluation['tier'],
  reassessment: ReassessmentState | null,
): Walked {
  return { primary, alsoDue, reason: primary.reason, tier, reassessment }
}

/**
 * The step that leads at imminent risk, or null at any other tier.
 *
 * ⚠️ A protocol that has an imminent group without this step throws rather than
 * returning null: the caller would then lead with whatever came next, which is
 * how a safety plan came to head the chart of a patient who should not be alone.
 */
function emergencyEvaluation(
  pathway: PathwayModel,
  tier: NonNullable<PathwayEvaluation['tier']>,
  reason: string,
): PathwayObligation | null {
  if (tier.code !== 'imminent') return null
  const group = tierGroup(pathway, tier.code)
  if (!group) return null
  const action = group.children.find(c => c.id === EMERGENCY_EVALUATION_ACTION)
  if (!action) return bail(`the imminent tier states no "${EMERGENCY_EVALUATION_ACTION}" step`)
  return obligation({ kind: 'emergency-evaluation', action, reason, urgency: urgencyForTier(tier.code) })
}

/**
 * The step to launch when the primary has nothing to launch, or null.
 *
 * An emergency evaluation has no form, so a screen that drew a button for the
 * primary alone would offer none at all — and lose the assessment an acute
 * positive screen still needs. The surfaces show this one after the primary.
 */
export function stepAfterPrimary({ primary, alsoDue }: PathwayEvaluation): PathwayObligation | null {
  if (!primary || primary.tool) return null
  return alsoDue.find(o => !!o.tool) ?? null
}

/**
 * The obligations a tier carries, in the order the audit's table ranks them.
 *
 * ⚠️ **The ranking is here and not in the artifact** — see the module header.
 * The pathway's own `action` order puts crisis resources before the safety
 * plan; FHIR does not make that a priority, and decision §7.2 ranks the safety
 * plan first at moderate and high.
 */
function evaluateTier(params: {
  pathway: PathwayModel
  slice: PatientSlice
  tier: NonNullable<PathwayEvaluation['tier']>
  tiers: TierPoint[]
  now: Date
}): Walked {
  const { pathway, slice, tier, tiers, now } = params

  const group = tierGroup(pathway, tier.code)
  if (!group) {
    return {
      primary: null,
      alsoDue: [],
      reason: `Nothing is due. The published pathway states no obligations for ${tier.display.toLowerCase()}.`,
      tier,
      reassessment: null,
    }
  }

  // The trigger is the start of the CURRENT unbroken run of this tier — the
  // assessment that put the patient here, not the most recent one to confirm
  // it. A reassessment that reports the same tier does not re-owe a safety plan
  // the patient already has; an escalation to a new tier does.
  let runStart = tiers.at(-1)
  for (let i = tiers.length - 1; i >= 0; i--) {
    if (tiers[i].code !== tier.code) break
    runStart = tiers[i]
  }
  const triggerAt = runStart?.at ?? Number.NEGATIVE_INFINITY
  const trigger =
    artifactPhrase(runStart?.observation, slice, now) ??
    (runStart?.date
      ? `Risk recorded ${shortDate(runStart.date, now)}`
      : // No tier Observation at all — the tier came off the open episode, which
        // is where it is cached between assessments.
        'Risk on the open episode')
  const reason = `${trigger}: ${tier.display.toLowerCase()}.`
  const urgency = urgencyForTier(tier.code)

  const recordedAfter = (resources: FhirResourceLike[], profile?: string): boolean =>
    dated(resources).some(d => d.at >= triggerAt && (!profile || conformsTo(d.resource, profile)))

  const emergency = emergencyEvaluation(pathway, tier, reason)
  const candidates: Array<{ obligation: PathwayObligation; satisfied: boolean } | null> = [
    // Imminent only, and first. Nothing on file retires it but a later tier.
    emergency && { obligation: emergency, satisfied: false },

    // Safety plan — any Stage-4 care plan (Stanley-Brown, the CAMS
    // stabilization plan, the crisis response plan) recorded since the trigger.
    withAction(childFor(group, SAFETY_PLAN_CANONICAL), action => ({
      obligation: obligation({
        kind: 'safety-plan',
        action,
        reason,
        urgency,
        tool: toolForActivityDefinition(action.definitionCanonical),
      }),
      satisfied: recordedAfter(
        (slice.carePlans ?? []).filter(
          cp => stageForArtifact(cp) === 'document-safety-actions',
        ),
      ),
    })),

    // Crisis resources — the Communication the ShareCrisisResources activity emits.
    withAction(childFor(group, CRISIS_RESOURCES_CANONICAL), action => ({
      obligation: obligation({
        kind: 'crisis-resources',
        action,
        reason,
        urgency,
        tool: toolForActivityDefinition(action.definitionCanonical),
      }),
      satisfied: recordedAfter(
        (slice.communications ?? []),
        CRISIS_RESOURCES_PROFILE,
      ),
    })),

    // The STAT safety evaluation — satisfied by the one part of it SPiER
    // records, the means-safety counseling Procedure.
    withAction(group.children.find(c => c.id.endsWith('stat-safety-evaluation')), action => ({
      obligation: obligation({
        kind: 'stat-safety-evaluation',
        action,
        reason,
        urgency,
        tool: toolForActivityDefinition(MEANS_SAFETY_CANONICAL),
      }),
      satisfied: recordedAfter((slice.procedures ?? []), COUNSELING_PROFILE),
    })),

    // The direct question — standing, so never satisfied and never primary.
    withAction(group.children.find(c => c.id.endsWith('every-contact-question')), action => ({
      obligation: obligation({ kind: 'direct-question', action, reason, urgency, standing: true }),
      satisfied: false,
    })),
  ]

  // The cadence, last: it is what remains once the tier's acts are done.
  const reassessAction = childFor(group, REASSESSMENT_SCHEDULE_CANONICAL)
  const lastAssessment = tiers.at(-1)?.date ?? null
  const reassessment = reassessmentStateForTier(tier.code, lastAssessment, now)
  const reassessDue =
    reassessment.kind === 'scheduled' &&
    (reassessment.status === 'overdue' || reassessment.status === 'due-today')
  if (reassessAction) {
    // The reassessment is another administration of the pathway's own
    // assessment, so it launches what the assess step names.
    const assessStep = stepAtStage(pathway, 'clarify-risk')
    const realization = assessStep?.children.find(c => !!c.definitionCanonical)
    candidates.push({
      obligation: obligation({
        kind: 'reassess',
        action: reassessAction,
        // The published title states the rule ("on the published cadence for
        // this tier"); a card headline has to state the act.
        title: 'Reassess suicide risk',
        reason: `${reason} ${reassessmentStatusLabel(reassessment)}.`,
        urgency: reassessDue && urgency === 'routine' ? 'elevated' : urgency,
        tool: toolForActivityDefinition(realization?.definitionCanonical),
      }),
      satisfied: !reassessDue,
    })
  }

  const present = candidates.filter((c): c is { obligation: PathwayObligation; satisfied: boolean } => !!c)
  const outstanding = present.filter(c => !c.satisfied).map(c => c.obligation)
  const primary = outstanding.find(o => !o.standing) ?? null
  const alsoDue = outstanding.filter(o => o !== primary)

  return {
    primary,
    alsoDue,
    reason: primary
      ? primary.reason
      : reassessment.kind === 'scheduled'
        ? `Nothing is due. ${reason} Next reassessment ${shortDate(reassessment.dueDate, now)}.`
        : `Nothing is due. ${reason}`,
    tier,
    reassessment,
  }
}

function withAction<T>(action: PathwayAction | undefined, build: (a: PathwayAction) => T): T | null {
  return action ? build(action) : null
}
