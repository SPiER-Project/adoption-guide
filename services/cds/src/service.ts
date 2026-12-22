/**
 * Pure CDS Hooks service logic: no Hono, no Workers APIs. It holds no patient
 * data and derives nothing of its own. The host hands over the patient's record
 * in `prefetch`, and the record goes through the code the chart uses:
 *
 *   prefetch → assembleSlice → buildCdsCards → CDS Hooks 2.0 Card[]
 *
 * ⚠️ **It asks for everything the pathway reads, not just the forms.** Until
 * 2026-12-22 it asked for completed QuestionnaireResponses only, so it
 * recommended safety plans and follow-ups the chart already held.
 *
 * ⚠️ **It never answers from demo data.** A call with no forms used to be
 * answered from the bundled demo patient with the same id, or with an empty
 * card list, which reads as "nothing is due". A patient whose record is empty is
 * told to be screened; a call that did not send the record is refused.
 *
 * One thing differs from the app on purpose: with `smartLaunchUrl` set, card
 * links are `type: "smart"`, for a host that can perform the launch.
 */
import { buildCdsCards } from '@spier/core/lib/cdsHooks'
import { PATIENT_VIEW_PREFETCH, REQUIRED_PREFETCH } from '@spier/core/lib/cdsHooks/patientViewPrefetch'
import type { CdsServiceResponse } from '@spier/core/lib/cdsHooks/types'
import { SLICE_READS, type SliceKey } from '@spier/core/lib/dataSource/chartReads'
import { assembleSlice, emptyBuckets } from '@spier/core/lib/dataSource/chartSlice'
import type { FhirResource } from '@spier/core/types/fhir'
import type { CdsHookRequest, CdsServiceDefinition } from './types'

/** Machine id — the patient-view invocation path is `/cds-services/{SERVICE_ID}`. */
export const SERVICE_ID = 'spier-patient-view'

/** Discovery entry for the one hook we implement. */
export const PATIENT_VIEW_SERVICE: CdsServiceDefinition = {
  hook: 'patient-view',
  id: SERVICE_ID,
  title: 'SPiER Suicide-Safer Pathway',
  description:
    "Surfaces the patient's next suicide-safer-care step as CDS Hooks cards, from their suicide-risk assessments (ASQ, PHQ-9, C-SSRS, SBQ-R, CAMS) and the care already on file.",
  prefetch: PATIENT_VIEW_PREFETCH,
}

/**
 * The resources of one type in a prefetch value, or `undefined` when the host
 * did not supply it.
 *
 * ⚠️ `null` and a missing key are different answers in CDS Hooks 2.0: `null`
 * says the host looked and the patient has none, and a key it could not or would
 * not fill is left out. An OperationOutcome is a failed query, so it counts as
 * left out. A bare resource or an array is tolerated beside the searchset Bundle.
 */
function prefetched(value: unknown, type: string): FhirResource[] | undefined {
  if (value === undefined) return undefined
  if (value === null) return []
  const { resourceType, entry } = value as { resourceType?: string; entry?: Array<{ resource?: unknown }> }
  const isWanted = (r: unknown): r is FhirResource =>
    !!r && typeof r === 'object' && (r as FhirResource).resourceType === type
  if (Array.isArray(value)) return value.filter(isWanted)
  if (resourceType === 'Bundle') return (entry ?? []).map(e => e.resource).filter(isWanted)
  return isWanted(value) ? [value] : undefined
}

export interface PatientViewOptions {
  /**
   * The app's SMART `launch_uri`. When given, card links are `type: "smart"`
   * launches carrying the tool in `appContext` — see `SmartLaunchLinks` in
   * packages/core/src/lib/cdsHooks/cards.ts. Omitted, they stay `type: "absolute"`.
   */
  smartLaunchUrl?: string
}

export type PatientViewResult =
  | { ok: true; response: CdsServiceResponse }
  /** The required prefetch keys the host left out. */
  | { ok: false; missing: string[] }

export function buildPatientViewResponse(
  request: CdsHookRequest,
  options: PatientViewOptions = {},
): PatientViewResult {
  const buckets = emptyBuckets()
  const missing: string[] = []
  const unread: SliceKey[] = []
  for (const { key, type } of SLICE_READS.filter(read => read.pathway)) {
    const resources = prefetched(request.prefetch?.[key], type)
    if (!resources) (REQUIRED_PREFETCH.includes(key) ? missing : unread).push(key)
    // A stored result points at its form by id, so a form sent without one gets
    // one, and two such forms are not mistaken for each other.
    buckets[key] = (resources ?? []).map((r, i) => (r.id ? r : { ...r, id: `prefetched-${key}-${i}` }))
  }
  if (missing.length > 0) return { ok: false, missing }

  const cards = buildCdsCards({
    record: assembleSlice(buckets, unread),
    // Every catalogued tool. The embedded panel applies the SAME rule in panel
    // chrome (apps/clinical/src/lib/toolEnablement.ts). Change one, change both.
    isToolEnabled: () => true,
    smartLaunch: options.smartLaunchUrl ? { launchUrl: options.smartLaunchUrl } : undefined,
  })
  return { ok: true, response: { cards } }
}
