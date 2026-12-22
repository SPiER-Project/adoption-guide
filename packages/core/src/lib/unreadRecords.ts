/**
 * The parts of a chart the EHR would not hand over, and how a clinician is told.
 *
 * ⚠️ **"Could not be read" and "none on file" are different answers.** Thirteen
 * of the chart's fifteen reads are best-effort, and until 2026-12-22 a refused
 * one became an empty list: the chart then recommended a safety plan the patient
 * already had, and the caseload said "No open episode" about an episode nobody
 * had looked at. The failed reads now travel on the slice (`PatientSlice.unread`)
 * and every surface that speaks about absence asks for them.
 */
import { SLICE_READS, type SliceKey } from './dataSource/chartReads'
import type { PatientSlice } from '../types/fhir'

/** What each read holds, in the clinician's words. `Record` makes a new read a compile error until worded. */
const WORDS: Record<SliceKey, string> = {
  questionnaireResponses: 'completed forms',
  surveyObservations: 'results',
  procedureObservations: 'means-safety steps',
  carePlans: 'safety plans',
  communications: 'contact and handoff records',
  episodes: 'care episodes',
  flags: 'chart alerts',
  tasks: 'safety tasks',
  documentReferences: 'discharge packets',
  serviceRequests: 'referrals',
  appointments: 'follow-up visits',
  consents: 'sharing decisions',
  procedures: 'lethal-means counseling records',
  conditions: 'problems',
  encounters: 'visit details',
}

const CORE_KEYS = SLICE_READS.filter(read => read.core).map(read => read.key)

/** The keys of `wanted` that could not be read, in the read table's order. */
export function unreadAmong(unread: readonly SliceKey[] | undefined, wanted: readonly SliceKey[]): SliceKey[] {
  return SLICE_READS.map(read => read.key).filter(key => wanted.includes(key) && !!unread?.includes(key))
}

/** Whether the chart itself could not be read, rather than one part of it. */
export function isChartUnread(unread: readonly SliceKey[] | undefined): boolean {
  return unreadAmong(unread, CORE_KEYS).length > 0
}

/** "Safety plans, referrals and care episodes", to open a sentence. */
export function unreadWords(keys: readonly SliceKey[]): string {
  const words = unreadAmong(keys, keys).map(key => WORDS[key])
  const list = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? '')
  return list.charAt(0).toUpperCase() + list.slice(1)
}

/** A chart nothing could be read from. Not the same as an empty one. */
export const UNREAD_SLICE: PatientSlice = {
  responses: [],
  observations: [],
  carePlans: [],
  riskAlerts: [],
  unread: SLICE_READS.map(read => read.key),
}
