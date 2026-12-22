import React, { useMemo, useCallback, useSyncExternalStore } from 'react'
import { formatPatientDisplay } from '@spier/tool-views/data/demoPatient'

/**
 * ⚠️ A module-level constant, not a fresh `[]` — this goes into the context
 * value, and a new array each render would invalidate every consumer's memo.
 *
 * It is empty because neither app carries a demo population any more: the
 * guide's fillers want the blank state and the clinical app reads its cohort
 * from the server (`useRegistrySlices` takes the `servedCohort` path inside a
 * SMART session). See LocalDataSource's constructor.
 */
const EMPTY_POPULATION: RegistryPatient[] = []

/** Stable, so a chart that read in full does not change the context value. */
const NONE_UNREAD: readonly SliceKey[] = []
import {
  PatientContext,
  type PatientContextType,
  type PopulationPatient,
} from '@spier/tool-views/context/PatientContext'
import { localDataSource } from '../lib/dataSource/localDataSource'
import { MRN_SYSTEM } from '@spier/core/lib/fhircast'
import type { FhirDataSource } from '@spier/core/lib/dataSource/types'
import type { SliceKey } from '@spier/core/lib/dataSource/chartReads'
import type { RegistryPatient } from '@spier/core/lib/registry'
import { useActivePatientId } from '../hooks/useActivePatientId'
import { usePatientOpenBroadcast } from '../hooks/usePatientOpenBroadcast'
import { usePatientSlice } from '../hooks/usePatientSlice'
import { useCorrelatedSave } from '../hooks/useCorrelatedSave'
import type { PatientResource, ScenarioEncounter } from '@spier/core/types/fhir'
import type { SmartClient } from '@spier/core/types/smartClient'
import type { WritebackReport } from '@spier/core/lib/writeback/types'
import type { SmartPatientSummary } from '../lib/smartPatient'

/**
 * A live SMART session, handed in from outside — by `SmartPatientProvider`, the
 * clinical app's wrapper, which is the one module that reads the SMART context
 * and builds the server-backed source.
 *
 * ⚠️ **This module imports neither, on purpose.** The Adoption Guide mounts
 * `PatientProvider` bare: its fillers write into the unseeded local store and
 * nothing else. When this provider called `useSmart()` and constructed a
 * `SmartDataSource` itself, every app that mounted it carried the server-backed
 * source — so a SMART launch aimed at the guide's origin would have written a
 * clinician's form to a real FHIR server from a page that "carries no data
 * source". `check:guide-boundary` now fails the guide on either module.
 */
export interface SmartBinding {
  client: SmartClient | null
  patient: SmartPatientSummary | null
  /** The server-backed source for this session; null without one. */
  source: (FhirDataSource & { readonly writebackReport: WritebackReport | null }) | null
}

/** No SMART session: the guide always, and the clinical app before a launch. */
const NO_SMART: SmartBinding = { client: null, patient: null, source: null }

// PopulationPatient, PatientContextType, the context object and usePatient all
// live in PatientContext.ts so this module stays component-only.
//
// What is left here is deliberately only the wiring: which data source is
// active, which patient it is keyed to, and the Patient resource the banner
// shows. The four concerns that used to sit alongside it are hooks now (#126) —
// useActivePatientId, usePatientOpenBroadcast, usePatientSlice and
// useCorrelatedSave, the last of which carries all the clinical decisions.

/**
 * ⚠️ The MRN system is core's `MRN_SYSTEM`, IMPORTED — never a literal here.
 * The demo registry reads each patient's MRN out of the Patient JSON in
 * packages/demo-population/src/patients/ under that same constant, and
 * `npm run check:patients` fails if an identifier `system` in this file is
 * anything but that import. Until 2026-10-06 the gate regex-scraped the first
 * `identifier: [{ system: '…' }]` literal in this file instead — which, once the
 * builder used a local constant, was BLANK_PATIENT's literal below, so a typo in
 * the constant the app actually emitted passed.
 */
function populationToFhir(p: PopulationPatient) {
  const [given, ...familyParts] = p.displayName.split(' ')
  return {
    resourceType: 'Patient' as const,
    id: p.id,
    name: [
      {
        use: 'official' as const,
        given: [given ?? ''],
        family: familyParts.join(' '),
      },
    ],
    birthDate: p.dob,
    gender: p.gender.toLowerCase(),
    identifier: [
      { system: MRN_SYSTEM, value: p.mrn },
    ],
  }
}

// Build a FHIR-ish Patient resource that represents the blank state, so
// downstream code (formatPatientDisplay) still gets a defined shape.
const BLANK_PATIENT = {
  resourceType: 'Patient' as const,
  id: 'blank',
  name: [{ use: 'official' as const, given: [''], family: '' }],
  birthDate: '',
  gender: '',
  identifier: [{ system: MRN_SYSTEM, value: '' }],
}

export function PatientProvider({
  children,
  dataSource = localDataSource,
  populationPatients = EMPTY_POPULATION,
  smart = NO_SMART,
}: {
  children: React.ReactNode
  /** The SMART session, if any — see `SmartBinding`. Absent in the guide. */
  smart?: SmartBinding
  /** Injectable for tests and the future SMART-backed source; defaults to the
   *  shared localStorage/scenario source. */
  dataSource?: FhirDataSource
  /**
   * The locally-known roster, for the offline path in `useRegistrySlices`.
   *
   * ⚠️ **Defaults to EMPTY, and neither app passes one.** It used to be
   * `POPULATION_PATIENTS` imported straight from `@spier/demo-population`,
   * which put 14 synthetic patients into every bundle reaching this provider —
   * the guide's included. Injectable rather than deleted because the offline
   * registry path is real behaviour with real tests; what changed is that
   * nothing in production injects a roster.
   */
  populationPatients?: RegistryPatient[]
}) {
  const { patient: smartPatient, client: smartClient, source: smartSource } = smart

  // The roster doubles as the URL allowlist: an id is servable locally exactly
  // when this deployment was given that patient. Empty by default, so a bare
  // build refuses every id — see the hook's own note.
  const isAllowedPatientId = useMemo(() => {
    const ids = new Set(populationPatients.map((p) => p.id))
    return (id: string) => ids.has(id)
  }, [populationPatients])
  const activePatientId = useActivePatientId(isAllowedPatientId)

  // SMART patient (if connected) wins over population/blank — both for the
  // Patient resource shown in the banner and for where chart data comes from.
  const isSmartConnected = !!(smartPatient && smartPatient.name)
  const smartPatientId = smartPatient?.id ?? smartClient?.patient.id ?? null

  /**
   * A SMART session exists, with or without a patient in it.
   *
   * ⚠️ **`isSmartConnected` cannot answer this, and the difference is the whole
   * of #401's app half.** That flag is derived from the SMART *patient* having a
   * name, which is right for "whose chart is this" and wrong for "is a server
   * connected": a **worklist launch has no patient at all**, so it reads as *not
   * connected*, and everything downstream then took the local path — the app
   * would have rendered fourteen bundled demo patients beside a live server
   * connection while reporting `scope: 'registry'`. That is blocker 1 (#390)
   * reappearing through a door nobody had opened yet.
   */
  const isSmartSession = !!smartClient

  usePatientOpenBroadcast({ activePatientId, isSmartConnected })

  // Under SMART, chart data is read from / written to the connected FHIR
  // server via SmartDataSource; otherwise the injected source (default: the
  // localStorage/scenario store). The slice key follows suit: the SMART
  // patient id versus the population id.
  // ⚠️ Keyed on the SESSION, not on there being a patient. A worklist launch has
  // a client and no patient; requiring `smartPatientId` here sent it to the local
  // store, which is the one outcome this whole phase exists to prevent. The chart
  // still needs a patient — `SmartDataSource.getSlice(null)` throws, and the
  // chart surfaces that as its error state, which is the honest answer to
  // "show me a chart" in a session that has no chart.
  const activeSource: FhirDataSource = smartSource ?? dataSource
  const sliceKey = smartSource ? smartPatientId : activePatientId

  const sliceState = usePatientSlice(activeSource, sliceKey)
  const slice = sliceState.slice

  // The SMART writeback scorecard (#350). Read through useSyncExternalStore
  // rather than an effect + setState: the report lives on the data source (see
  // SmartDataSource.writebackReport), which is exactly the "external mutable
  // store" this hook exists for, and an effect that seeds state synchronously
  // trips react-hooks/set-state-in-effect.
  //
  // It is deliberately NOT folded into the slice load: a writeback where every
  // tier failed changes nothing about the slice, but is precisely what the
  // scorecard exists to show. Null for the local source, so no scorecard renders.
  //
  // getSnapshot must be referentially stable between changes — it is, because
  // `writebackReport` returns the stored object, replaced only by a new writeback.
  const subscribeWriteback = useCallback(
    (onChange: () => void) => smartSource?.subscribe(onChange) ?? (() => {}),
    [smartSource],
  )
  const getWritebackReport = useCallback(
    () => smartSource?.writebackReport ?? null,
    [smartSource],
  )
  const writebackReport = useSyncExternalStore(subscribeWriteback, getWritebackReport)

  const { addCarePlan, addResponse, addArtifact, saveError } = useCorrelatedSave({
    activeSource,
    sliceKey,
    slice,
  })

  const populationPatient =
    null

  // Read-only scenario walkthrough timeline. Sourced from the static scenario,
  // not the mutable store, so submitted assessments never overwrite it.
  // Suppressed under SMART, where the connected EHR's real chart is authoritative.
  const walkthrough = useMemo<ScenarioEncounter[]>(
    () =>
      !isSmartConnected && activePatientId !== null
        ? []
        : [],
    [isSmartConnected, activePatientId],
  )

  const activePatient = useMemo<PatientResource>(() => {
    // fhirclient returns a FHIR R4 Patient; the local SmartContext typing is a
    // looser subset, so coerce at the boundary.
    if (isSmartConnected && smartPatient) return smartPatient as unknown as PatientResource
    if (populationPatient) return populationToFhir(populationPatient)
    return BLANK_PATIENT
  }, [isSmartConnected, smartPatient, populationPatient])

  const patientDisplay = useMemo(
    () => formatPatientDisplay(activePatient),
    [activePatient],
  )

  const value = useMemo<PatientContextType>(
    () => ({
      dataSource: activeSource,
      patient: activePatient,
      patientDisplay,
      isSmartConnected,
      isSmartSession,
      activePatientId,
      populationPatient,
      populationPatients,
      walkthrough,
      carePlans: slice.carePlans,
      addCarePlan,
      responses: slice.responses,
      addResponse,
      observations: slice.observations,
      communications: slice.communications ?? [],
      episodes: slice.episodes ?? [],
      encounters: slice.encounters ?? [],
      flags: slice.flags ?? [],
      tasks: slice.tasks ?? [],
      documentReferences: slice.documentReferences ?? [],
      serviceRequests: slice.serviceRequests ?? [],
      appointments: slice.appointments ?? [],
      consents: slice.consents ?? [],
      procedures: slice.procedures ?? [],
      conditions: slice.conditions ?? [],
      riskAlerts: slice.riskAlerts,
      unread: slice.unread ?? NONE_UNREAD,
      addArtifact,
      isSliceLoading: sliceState.isLoading,
      dataSourceError: sliceState.error ?? saveError,
      writebackReport,
    }),
    [
      activeSource,
      activePatient,
      patientDisplay,
      isSmartConnected,
      isSmartSession,
      activePatientId,
      populationPatient,
      // ⚠️ Read at line 215 but absent from this list until the tooling hoist
      // put packages/ under `eslint .` for the first time. It cannot bite
      // today — neither app passes the prop, so it is the stable
      // EMPTY_POPULATION constant — which is exactly why nothing noticed.
      populationPatients,
      walkthrough,
      slice,
      sliceState.isLoading,
      sliceState.error,
      saveError,
      writebackReport,
      addCarePlan,
      addResponse,
      addArtifact,
    ],
  )

  return <PatientContext.Provider value={value}>{children}</PatientContext.Provider>
}
