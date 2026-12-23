/**
 * One patient's search results, turned into the slice every SPiER surface reads.
 * Shared by the chart (`smartDataSource.ts`) and the CDS service, so the same
 * record cannot be read two ways.
 */
import { toolForQuestionnaireUrl, stripCanonicalVersion } from '../../data/catalog'
import { deriveFromResponse } from '../deriveFromResponse'
import { highestRiskLevel, type RiskAlert } from '../observationMappers'
import { timeOf } from '../recordQueries'
import { derivedFromTargets, isRetracted } from '../standing'
import type {
  AppointmentResource,
  CarePlanResource,
  CommunicationResource,
  ConditionResource,
  ConsentResource,
  DocumentReferenceResource,
  EncounterResource,
  EpisodeOfCareResource,
  FhirResource,
  FlagResource,
  ObservationResource,
  PatientSlice,
  ProcedureResource,
  QuestionnaireResponseResource,
  ServiceRequestResource,
  StoredResponse,
  TaskResource,
} from '../../types/fhir'
import { SLICE_READS, type SliceBuckets, type SliceKey } from './chartReads'

/** Display name for a fetched QR: catalog tool by canonical URL, else the
 *  canonical's last path segment, else the resource id. */
function questionnaireNameFor(qr: QuestionnaireResponseResource): string {
  const tool = toolForQuestionnaireUrl(qr.questionnaire)
  if (tool) return tool.shortName ?? tool.name
  if (qr.questionnaire) {
    const tail = stripCanonicalVersion(qr.questionnaire).split('/').pop()
    if (tail) return tail
  }
  return `QuestionnaireResponse/${qr.id ?? 'unknown'}`
}

function toStoredResponse(qr: QuestionnaireResponseResource): StoredResponse {
  const meta = qr.meta as { lastUpdated?: string } | undefined
  return {
    id: qr.id ?? `qr-${Math.random().toString(36).slice(2)}`,
    questionnaireName: questionnaireNameFor(qr),
    completedAt: qr.authored ?? meta?.lastUpdated ?? '',
    resource: qr,
  }
}

export function emptyBuckets(): SliceBuckets {
  return Object.fromEntries(SLICE_READS.map(r => [r.key, [] as FhirResource[]])) as SliceBuckets
}

/**
 * One patient's buckets, turned into the slice the app reads. `unread` names the
 * buckets that are empty because the read failed.
 */
export function assembleSlice(buckets: SliceBuckets, unread: readonly SliceKey[] = []): PatientSlice {
  // A server may return the same Observation under both category queries.
  const observations = [...buckets.surveyObservations, ...buckets.procedureObservations].filter(
    (o, i, all) => !o.id || all.findIndex(x => x.id === o.id) === i,
  )

  const responses = buckets.questionnaireResponses
    .map(qr => toStoredResponse(qr as QuestionnaireResponseResource))
    .sort((a, b) => new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime())

  // Recompute risk alerts from the QRs in chronological order, keeping the
  // latest alert per tool — the same upsert semantics as the local store. Two
  // forms of one instant have no latest, so the more severe alert is kept.
  // A withdrawn form raises none, and nor does a form any of whose results was
  // withdrawn: recomputing from its answers would restate what the EHR took back.
  let riskAlerts: RiskAlert[] = []
  const alertAt = new Map<string, string>()
  const withdrawnForms = new Set(observations.filter(isRetracted).flatMap(derivedFromTargets))
  for (const r of responses) {
    if (isRetracted(r.resource) || withdrawnForms.has(`QuestionnaireResponse/${r.resource.id}`)) continue
    const derived = deriveFromResponse(r.resource)
    if (!derived) continue
    const alert = derived.riskAlert
    const held = riskAlerts.find(a => a.tool === alert.tool)
    const tied = held && timeOf(alertAt.get(alert.tool)) === timeOf(r.completedAt)
    if (tied && highestRiskLevel([held, alert]) !== alert.level) continue
    alertAt.set(alert.tool, r.completedAt)
    riskAlerts = [...riskAlerts.filter(a => a.tool !== alert.tool), alert]
  }

  return {
    responses,
    observations: observations as ObservationResource[],
    carePlans: buckets.carePlans as CarePlanResource[],
    communications: buckets.communications as CommunicationResource[],
    episodes: buckets.episodes as EpisodeOfCareResource[],
    flags: buckets.flags as FlagResource[],
    tasks: buckets.tasks as TaskResource[],
    documentReferences: buckets.documentReferences as DocumentReferenceResource[],
    serviceRequests: buckets.serviceRequests as ServiceRequestResource[],
    appointments: buckets.appointments as AppointmentResource[],
    consents: buckets.consents as ConsentResource[],
    procedures: buckets.procedures as ProcedureResource[],
    conditions: buckets.conditions as ConditionResource[],
    encounters: buckets.encounters as EncounterResource[],
    riskAlerts,
    ...(unread.length > 0 ? { unread: [...unread] } : {}),
  }
}
