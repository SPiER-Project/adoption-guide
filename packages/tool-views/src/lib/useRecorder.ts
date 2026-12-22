/**
 * One recorder's save: write what the submit built, then say how it went.
 *
 * ⚠️ **A recorder reports the EHR's answer, not the button's.** Until 2026-12-22
 * each of the eleven called `addArtifact` and set its success sentence in the
 * next line, so a refused caring contact read as a recorded one. The write lives
 * here so that no view can say "recorded" without having waited.
 *
 * ⚠️ **Several resources are written in order, stopping at the first refusal.**
 * The order is the view's and carries meaning: closing an episode writes the
 * closed episode and then clears its banner, and a banner cleared over an episode
 * the EHR refused to close would hide an open one. What was not written is kept,
 * and `saveRest` sends only that — pressing the form's button again would record
 * the first part twice.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { DataSourceFailure } from '@spier/core/lib/dataSource/failure'
import type { FhirResource } from '@spier/core/types/fhir'
import { usePatient } from '../context/PatientContext'

/** What the frame draws — pass the whole of it to `WorkflowForm`. */
export interface RecorderStatus {
  saving: boolean
  /** The success sentence, once everything is on the chart. */
  notice: string | null
  /** What the most recent submit has put on the chart. */
  written: FhirResource[]
  failure: DataSourceFailure | null
  /** Present when only part of a submit landed: write the remainder. */
  saveRest: (() => void) | null
}

export interface Recorder extends RecorderStatus {
  /**
   * Write `resources` in order, then report `notice`. `onLanded` clears the form,
   * and runs only once something is on the chart: a refused entry stays typed in.
   */
  record: (notice: string, resources: FhirResource[], onLanded?: () => void) => void
}

interface Attempt {
  patientId: string | null
  phase: 'saving' | 'settled'
  notice: string
  written: FhirResource[]
  remaining: FhirResource[]
  failure: DataSourceFailure | null
  /**
   * The part of `failure` a retry cannot clear: something landed and its link to
   * the visit did not. Kept apart from the refusal that stopped the submit,
   * which a successful retry does clear.
   */
  linkFailure: DataSourceFailure | null
}

export function useRecorder(): Recorder {
  const { addArtifact, activePatientId } = usePatient()
  const [state, setState] = useState<Attempt | null>(null)

  // A save outlives a render, and the patient can change under a mounted
  // recorder. An answer about the previous patient must not be reported on this
  // one's form, and the rest of it must not be offered for this one's chart.
  const attempt = state?.patientId === activePatientId ? state : null
  const patientNow = useRef(activePatientId)
  useEffect(() => {
    patientNow.current = activePatientId
  }, [activePatientId])

  // The double press, inside the frame before `saving` disables the form.
  const inFlight = useRef<{ patientId: string | null } | null>(null)

  const run = useCallback(
    async (start: Attempt, onLanded?: () => void) => {
      const { patientId, notice } = start
      if (inFlight.current?.patientId === patientId) return
      const token = { patientId }
      inFlight.current = token
      setState(start)

      const written = [...start.written]
      const remaining = [...start.remaining]
      let linkFailure = start.linkFailure
      let refusal: DataSourceFailure | null = null
      while (remaining.length > 0) {
        const outcome = await addArtifact(remaining[0])
        if (!outcome.landed) {
          refusal = outcome.failure
          break
        }
        linkFailure = outcome.failure ?? linkFailure
        written.push(...remaining.splice(0, 1))
      }

      if (inFlight.current === token) inFlight.current = null
      if (patientNow.current !== patientId) return
      const worst = refusal ?? linkFailure
      const failure: DataSourceFailure | null =
        worst && written.length > 0 ? { ...worst, kind: 'partly-saved' } : worst
      setState({ patientId, phase: 'settled', notice, written, remaining, failure, linkFailure })
      if (written.length > start.written.length) onLanded?.()
    },
    [addArtifact],
  )

  const record = useCallback(
    (notice: string, resources: FhirResource[], onLanded?: () => void) => {
      void run(
        {
          patientId: activePatientId,
          phase: 'saving',
          notice,
          written: [],
          remaining: resources,
          failure: null,
          linkFailure: null,
        },
        onLanded,
      )
    },
    [activePatientId, run],
  )

  const saving = attempt?.phase === 'saving'
  const settled = attempt?.phase === 'settled' ? attempt : null
  return {
    record,
    saving,
    notice: settled && !settled.failure ? settled.notice : null,
    written: settled?.written ?? [],
    failure: settled?.failure ?? null,
    saveRest:
      settled && settled.written.length > 0 && settled.remaining.length > 0
        ? () => void run({ ...settled, phase: 'saving' })
        : null,
  }
}
