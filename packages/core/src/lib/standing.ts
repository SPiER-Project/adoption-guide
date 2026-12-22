/**
 * Which records on a chart still stand.
 *
 * ⚠️ **On file is not the same as true.** FHIR keeps a record that was
 * withdrawn and says so in its `status`, so a chart that reads the buckets
 * without reading the status acts on what the EHR has taken back. Until
 * 2026-12-22 a C-SSRS entered in error went on driving the pathway, the
 * caseload and the CDS cards, and a revoked safety plan counted as a safety
 * plan in place.
 *
 * Two questions, because one kind of record needs them apart:
 *
 * - **retracted** — the record is not to be believed at all.
 * - **standing** — it is believed, AND what it describes happened. A contact
 *   marked not done is believed (its opt-out is real) and is not a contact.
 *
 * ⚠️ **A result does not outlive what it was read from.** Retracting a form in
 * an EHR leaves the results SPiER derived from it final, and retracting an
 * instrument's result leaves its harmonized tier. Both are followed back
 * through `derivedFrom`. Only that link is followed: a result that names no
 * source is judged on its own status.
 *
 * Withdrawn records stay listed on the chart, marked as such; what they lose
 * is their say in what is due. The measures ask the two status questions but do
 * not follow `derivedFrom`, because their published CQL does not.
 */
import type { PatientSlice } from '../types/fhir'

/** What this module reads off any resource. */
interface Judged {
  resourceType?: string
  id?: string
}
type JudgedFields = Judged & {
  status?: unknown
  docStatus?: unknown
  derivedFrom?: Array<{ reference?: string }>
}

/** Withdrawn by status, beyond `entered-in-error`, which every type has. */
const WITHDRAWN_STATUS: Record<string, string> = {
  // R4: the measurement was cancelled or aborted, so there is no result.
  Observation: 'cancelled',
  CarePlan: 'revoked',
}

/** Statuses that say the thing has not happened, or did not. */
const NOT_HAPPENED: Record<string, string[]> = {
  CarePlan: ['draft'],
  Communication: ['not-done', 'preparation'],
  Procedure: ['not-done', 'preparation'],
}

/** Whether the record itself says it is not to be believed. */
export function isRetracted(resource: Judged): boolean {
  const { resourceType = '', status, docStatus } = resource as JudgedFields
  return (
    status === 'entered-in-error' ||
    docStatus === 'entered-in-error' ||
    (status !== undefined && status === WITHDRAWN_STATUS[resourceType])
  )
}

/** Whether the record is believed and says the thing happened. */
export function isStanding(resource: Judged): boolean {
  const { resourceType = '', status } = resource as JudgedFields
  return !isRetracted(resource) && !NOT_HAPPENED[resourceType]?.includes(String(status))
}

/** The `Type/id` in a relative, absolute or versioned reference. */
export function referenceTarget(reference: string | undefined): string | undefined {
  return reference?.match(/([A-Za-z]+\/[^/]+)(?:\/_history\/[^/]+)?$/)?.[1]
}

/** The `Type/id` of everything a resource says it was derived from. */
export function derivedFromTargets(resource: Judged): string[] {
  return ((resource as JudgedFields).derivedFrom ?? [])
    .map(d => referenceTarget(d.reference))
    .filter((t): t is string => !!t)
}

/** A resource nothing can address by id is judged on its own status only. */
const refOf = (r: Judged): string | undefined => (r.id ? `${r.resourceType}/${r.id}` : undefined)

/**
 * A test for "withdrawn, or read from something withdrawn" over these
 * resources. Followed to the end of the chain: form → result → tier.
 */
export function withdrawnIn(resources: ReadonlyArray<Judged>): (resource: Judged) => boolean {
  const withdrawn = new Set<string>()
  const test = (r: Judged) => isRetracted(r) || derivedFromTargets(r).some(t => withdrawn.has(t))
  for (let before = -1; before !== withdrawn.size; ) {
    before = withdrawn.size
    for (const r of resources) {
      const ref = refOf(r)
      if (ref && test(r)) withdrawn.add(ref)
    }
  }
  return test
}

type ChartRecord = Partial<PatientSlice>

/** The same test, over one patient's record. */
export function withdrawnFrom(record: ChartRecord): (resource: Judged) => boolean {
  return withdrawnIn([...(record.responses ?? []).map(r => r.resource), ...(record.observations ?? [])])
}

/** The record with everything that does not stand left out. */
export function standingRecord<T extends ChartRecord>(record: T): T {
  const withdrawn = withdrawnFrom(record)
  const out: Record<string, unknown> = { ...record }
  for (const [key, bucket] of Object.entries(record)) {
    // The app's own reading and its list of failed reads, not FHIR records with a status.
    if (key === 'riskAlerts' || key === 'unread' || !Array.isArray(bucket)) continue
    out[key] = (bucket as Array<Judged & { resource?: Judged }>).filter(entry => {
      const resource = key === 'responses' ? entry.resource : entry
      return !!resource && isStanding(resource) && !withdrawn(resource)
    })
  }
  return out as T
}
