/**
 * ── #263 phase 4: the correlation hinge at runtime ──────────
 *
 * Every artifact the app records is filed against an Encounter, and that
 * Encounter names the episode. Extracted from `PatientProvider` (#126): this is
 * the provider's only real business logic, and the only part of it that decides
 * anything clinical.
 *
 * Three things make this less trivial than it looks:
 *
 *  * `slice` is React state, so two saves in the same tick would both read the
 *    same (encounter-less) slice and each mint an Encounter. The refs below are
 *    the within-tick memory that prevents that; `slice.encounters` is the
 *    across-render source of truth.
 *  * The Encounter is created lazily and does not claim the SPiEREncounter
 *    profile until an episode exists — see the note in lib/encounters.ts.
 *  * ⚠️ **The Encounter is correlation, never a precondition.** An EHR may own
 *    its Encounters and refuse ours, and until 2026-12-22 that one refusal
 *    aborted the save before the form was sent: a completed suicide-risk screen
 *    was lost. A refused Encounter now means the artifact is saved without one.
 *
 * All four branches here are covered by `PatientProvider.encounter.test.tsx`,
 * at provider level rather than as unit tests over the helpers: every one of
 * them is a property of how the pieces are *connected*, and none would fail if
 * a helper were correct but never called. Each was verified against a planted
 * defect before this was extracted.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { makeId } from '@spier/core/lib/id'
import {
  DataSourceError,
  toDataSourceFailure,
  type DataSourceFailure,
  type SaveOutcome,
} from '@spier/core/lib/dataSource/failure'
import { deriveFromResponse } from '@spier/core/lib/deriveFromResponse'
import { camsDispositionResolved, resolveCamsDrivers } from '@spier/core/lib/camsDriverResolution'
import {
  buildEpisode,
  findOpenEpisode,
  isPositiveScreen,
  pickEpisodeTrigger,
} from '@spier/core/lib/riskEpisode'
import {
  attachAppointment,
  attachEpisode,
  buildEncounter,
  findOpenEncounter,
  stampEncounter,
} from '@spier/core/lib/encounters'
import type { FhirDataSource } from '@spier/core/lib/dataSource/types'
import type {
  CarePlanResource,
  EncounterResource,
  EpisodeOfCareResource,
  FhirResource,
  PatientSlice,
  QuestionnaireResponseResource,
  StoredResponse,
} from '@spier/core/types/fhir'

export interface CorrelatedSave {
  addCarePlan: (carePlan: CarePlanResource) => Promise<SaveOutcome>
  addResponse: (
    questionnaireName: string,
    resource: QuestionnaireResponseResource,
  ) => Promise<SaveOutcome>
  addArtifact: (resource: FhirResource) => Promise<SaveOutcome>
  /** Null unless the most recent write failed. Coded — see `failure.ts`. */
  saveError: DataSourceFailure | null
}

/** File against the Encounter, or as it is when the EHR would not take one. */
function stampIfOpen<T extends { resourceType?: string }>(
  resource: T,
  encounter: EncounterResource | null,
): T {
  return encounter ? stampEncounter(resource, String(encounter.id)) : resource
}

export function useCorrelatedSave({
  activeSource,
  sliceKey,
  slice,
}: {
  activeSource: FhirDataSource
  sliceKey: string | null
  slice: PatientSlice
}): CorrelatedSave {
  // Write failures surface to the UI (the SMART server may reject a POST —
  // scope issues, validation); there is deliberately no silent fallback to
  // local storage. Cleared by the next successful write.
  const [saveError, setSaveError] = useState<DataSourceFailure | null>(null)
  // `op` calls `markLanded` once the thing being saved is on the chart, so a
  // failure after that point is reported as partial rather than as a lost save.
  // It passes what the EHR refused of the thing itself, which does not stop the
  // rest: a positive screen whose results were refused still opens its episode.
  const trackSave = useCallback(
    async (
      op: (markLanded: (refused?: DataSourceFailure | null) => void) => Promise<void>,
    ): Promise<SaveOutcome> => {
      let landed = false
      let refused: DataSourceFailure | null = null
      try {
        await op(part => {
          landed = true
          refused = part ?? null
        })
        setSaveError(refused)
        return { landed: true, failure: refused }
      } catch (err: unknown) {
        const thrown = toDataSourceFailure(err, 'save')
        const failure: DataSourceFailure = landed ? { ...thrown, kind: 'partly-saved' } : thrown
        setSaveError(failure)
        return { landed, failure }
      }
    },
    [],
  )

  const openEncounterRef = useRef<EncounterResource | null>(null)
  // The create in flight. Every save in the same tick waits on this one, so none
  // is stamped with an Encounter that is then refused.
  const pendingEncounterRef = useRef<Promise<EncounterResource | null> | null>(null)

  // A cached Encounter belongs to one patient. Clearing on key change stops an
  // artifact for patient B being filed against patient A's contact. Three lines,
  // and the only thing standing between a patient switch and a cross-patient
  // write: the cached Encounter is still open and still same-day, so
  // findOpenEncounter would accept it without complaint.
  useEffect(() => {
    openEncounterRef.current = null
    pendingEncounterRef.current = null
  }, [sliceKey])

  const ensureEncounter = useCallback(async (): Promise<EncounterResource | null> => {
    const nowIso = new Date().toISOString()

    const cached = openEncounterRef.current
    if (cached && findOpenEncounter([cached], nowIso)) return cached

    if (pendingEncounterRef.current) return pendingEncounterRef.current

    const existing = findOpenEncounter(slice.encounters ?? [], nowIso)
    if (existing) {
      openEncounterRef.current = existing
      return existing
    }

    const created = buildEncounter({ patientId: sliceKey, startIso: nowIso })
    const pending: Promise<EncounterResource | null> = activeSource
      .saveArtifact(sliceKey, created)
      .then(
        () => created,
        (err: unknown) => {
          // For whoever maintains the deployment. Not a `saveError`: what the
          // clinician recorded is still saved, and a site that refuses Encounters
          // would otherwise show an error after every good save.
          console.warn('Encounter not created; saving without one:', err)
          return null
        },
      )
    pendingEncounterRef.current = pending
    const settled = await pending
    // Not ours any more if the patient changed while the create was in flight.
    if (pendingEncounterRef.current === pending) {
      pendingEncounterRef.current = null
      openEncounterRef.current = settled
    }
    return settled
  }, [activeSource, sliceKey, slice.encounters])

  /**
   * Save one artifact against the active Encounter, handling the two types that
   * need something other than a plain `.encounter`:
   *
   *  * `Appointment` has no `.encounter` in R4, so the Encounter names it back.
   *  * `EpisodeOfCare` is what the Encounter points at, so saving one attaches
   *    it to the Encounter — which is also when the Encounter starts claiming
   *    the SPiER profile. This covers the manual recorder (RiskEpisodeView) and
   *    the automatic positive-screen path with one piece of code.
   */
  const saveAgainstEncounter = useCallback(
    async (resource: FhirResource, markLanded?: () => void) => {
      // An Encounter is not filed against itself.
      if (resource.resourceType === 'Encounter') {
        await activeSource.saveArtifact(sliceKey, resource)
        markLanded?.()
        return
      }

      const encounter = await ensureEncounter()
      await activeSource.saveArtifact(sliceKey, stampIfOpen(resource, encounter))
      markLanded?.()
      if (!encounter) return

      let updated = encounter
      if (resource.resourceType === 'Appointment' && typeof resource.id === 'string') {
        updated = attachAppointment(updated, resource.id)
      }
      if (resource.resourceType === 'EpisodeOfCare') {
        updated = attachEpisode(updated, resource as EpisodeOfCareResource)
      }
      if (updated !== encounter) {
        openEncounterRef.current = updated
        await activeSource.saveArtifact(sliceKey, updated)
      }
    },
    [activeSource, ensureEncounter, sliceKey],
  )

  const addCarePlan = useCallback(
    (carePlan: CarePlanResource) => {
      // CarePlans are non-QR artifacts — the source routes them into the
      // carePlans array and stamps _savedAt, same as any other artifact.
      return trackSave(markLanded => saveAgainstEncounter(carePlan, markLanded))
    },
    [saveAgainstEncounter, trackSave],
  )

  const addResponse = useCallback(
    (questionnaireName: string, resource: QuestionnaireResponseResource) => {
      // Resolve a single id up front — prefer the resource's own id, otherwise
      // mint one — and use it for the stored resource, the entry, AND the
      // derived Observations' Observation.derivedFrom reference, so they all
      // point at the same QuestionnaireResponse. (The SMART source swaps in
      // the server-assigned id on create.)
      const id = (resource as { id?: string }).id ?? `response-${makeId()}`
      // ⚠️ `authored` and the patient are stamped HERE, before derivation, not
      // after it. The form renderer sets neither, and the mappers take a result's
      // time and subject from the response (`responseTime`): stamped later — as
      // the SMART source does at write — every derived result would carry the
      // derivation clock and no patient, and a locally saved response would keep
      // no clinical time at all. The submit IS when the answers were gathered.
      const completedAt = resource.authored ?? new Date().toISOString()
      const storedResource: QuestionnaireResponseResource = {
        ...resource,
        id,
        authored: completedAt,
        ...(resource.subject || !sliceKey ? {} : { subject: { reference: `Patient/${sliceKey}` } }),
      }
      const entry: StoredResponse = {
        id,
        questionnaireName,
        completedAt,
        resource: storedResource,
      }
      // Derivation (QR → Observations + risk alert) is business logic, not the
      // source's job. deriveFromResponse returns null when the QR has no mapper
      // (e.g. Stanley-Brown / CAMS plans), in which case only the response is
      // persisted.
      const derived = deriveFromResponse(storedResource)
      return trackSave(
        async markLanded => {
          // The QR and everything derived from it happened at the same contact,
          // so they share one Encounter (#263). The QR is stamped too — it is the
          // artifact that most often triggers the episode, and
          // `QuestionnaireResponse.encounter` is a native R4 element.
          const encounter = await ensureEncounter()
          const stampedEntry: StoredResponse = {
            ...entry,
            resource: stampIfOpen(entry.resource, encounter),
          }
          const stampedDerived = derived
            ? {
                ...derived,
                observations: derived.observations.map(o => stampIfOpen(o, encounter)),
                conditions: derived.conditions.map(c => stampIfOpen(c, encounter)),
              }
            : null
          const saved = await activeSource.saveResponse(sliceKey, stampedEntry, stampedDerived)
          markLanded(saved.refused)

          // A CAMS Outcome/Disposition that records the episode as `resolved`
          // resolves every active CAMS driver on the chart, dated at the form.
          // ⚠️ NOT CLINICALLY REVIEWED — a clinician must review this rule
          // before it is made available externally; see camsDriverResolution.ts
          // and docs/decisions/cams-driver-resolution.md. Each driver is updated
          // in place (it keeps the Encounter it was recorded at), and before the
          // episode logic below, which returns early for anything but a screen.
          if (stampedDerived && camsDispositionResolved(stampedDerived.observations)) {
            const resolvedAt = entry.resource.authored ?? entry.completedAt
            for (const driver of resolveCamsDrivers(slice.conditions ?? [], resolvedAt)) {
              await activeSource.saveArtifact(sliceKey, driver)
            }
            // Drivers nobody could read are still open in the EHR.
            if (slice.unread?.includes('conditions')) {
              throw new DataSourceError('partly-saved', 'Condition could not be read, so no driver was resolved.')
            }
          }

          // Decision 1 (#263): a positive screen opens the episode, and the
          // episode names the screen that opened it. Only when none is already
          // open — a second positive screen belongs to the episode already
          // running, not to a new one.
          if (!stampedDerived || !isPositiveScreen(stampedDerived.riskAlert.level)) return
          if (findOpenEpisode(slice.episodes ?? [])) return
          // ⚠️ With the episodes unread, one may be open already, and a second
          // would split this patient's care. The clinician is told instead.
          if (slice.unread?.includes('episodes')) {
            throw new DataSourceError('partly-saved', 'EpisodeOfCare could not be read, so none was opened.')
          }

          // Named by a result only if the results are there to be named; the form
          // itself otherwise, rather than an Observation the EHR never stored.
          const triggerRef = pickEpisodeTrigger(
            saved.resultsStored ? stampedDerived.observations : [],
            stampedEntry.id,
          )
          if (!triggerRef) return // nothing to evidence it with; do not claim a positive screen

          const episode = buildEpisode({
            id: `episode-${makeId()}`,
            patientId: sliceKey,
            entryReason: 'positive-screen',
            startDate: new Date().toISOString(),
            triggerRef,
          })
          // Routed through saveAgainstEncounter so the Encounter gains the episode
          // reference — and with it the SPiER profile claim — in one place.
          await saveAgainstEncounter(episode)
        },
      )
    },
    [activeSource, ensureEncounter, saveAgainstEncounter, slice.conditions, slice.episodes, slice.unread, sliceKey, trackSave],
  )

  // Generic adder for non-Questionnaire workflow artifacts. The source routes
  // by resourceType into the matching slice array and stamps _savedAt.
  // QuestionnaireResponses are NOT handled here — use addResponse, which
  // additionally derives Observations.
  const addArtifact = useCallback(
    (resource: FhirResource) =>
      trackSave(markLanded => saveAgainstEncounter(resource, markLanded)),
    [saveAgainstEncounter, trackSave],
  )

  return { addCarePlan, addResponse, addArtifact, saveError }
}
