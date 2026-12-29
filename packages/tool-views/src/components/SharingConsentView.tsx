import { useMemo, useState } from 'react'
import { usePatient } from '../context/PatientContext'
import { makeId } from '@spier/core/lib/id'
import {
  buildSharingConsent,
  consentDecision,
  consentRecipient,
  currentSharingConsent,
  CONSENT_DECISIONS,
} from '@spier/core/lib/handoffs'
import { displayFor } from '@spier/core/lib/codedOption'
import { WorkflowForm, WorkflowField, WorkflowHint, RecordedList } from './WorkflowForm'
import { useRecorder } from '../lib/useRecorder'
import { formatDate, nowLocalIso, toIsoOrNow, todayLocalIso } from '../lib/dates'
import { Button } from '@spier/ui/Button'

/**
 * TL-032 — information-sharing consent / sharing status (Stage 5).
 *
 * Modelled with native Consent structures rather than SPiER-local codes, so any
 * consent engine can compute what to send or withhold at a handoff:
 * `provision.type` permit/deny is the decision, `provision.actor` the recipient,
 * `provision.period` the expiry.
 *
 * Note what the form does NOT have: a "patient declined" status. Declining is a
 * **deny provision**, not a separate state — and the nested deny below expresses
 * the harder real case, "share with the clinic, but not with this named support
 * person".
 *
 * Saving writes the record to the connected EHR under a SMART launch, and
 * keeps it in the browser otherwise. This records a consent decision; it does not enforce
 * it.
 */

function oneYearOut(): string {
  const d = new Date()
  d.setFullYear(d.getFullYear() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The instant recorded, and the clinician's own day for it: UTC may be a day ahead. */
function consentDates(dateTime: string) {
  return { dateTime, startDate: todayLocalIso(new Date(dateTime)) }
}

export function SharingConsentView() {
  const { activePatientId, consents } = usePatient()

  const [decision, setDecision] = useState(CONSENT_DECISIONS[0].code)
  const [recipient, setRecipient] = useState('')
  const [recordedAt, setRecordedAt] = useState(nowLocalIso())
  // Until the clinician changes the time it is the moment of saving, not of
  // opening the form: a corrected decision recorded from the same open form has
  // to be later than the one it corrects.
  const [timeEntered, setTimeEntered] = useState(false)
  const [expiry, setExpiry] = useState(oneYearOut())
  const [deniedActor, setDeniedActor] = useState('')
  const recorder = useRecorder()

  const current = useMemo(() => currentSharingConsent(consents), [consents])

  const draft = useMemo(
    () =>
      buildSharingConsent({
        id: 'consent-preview',
        patientId: activePatientId,
        ...consentDates(toIsoOrNow(recordedAt)),
        decision,
        recipient,
        expiry: expiry || undefined,
        deniedActor: deniedActor.trim() || undefined,
      }),
    [activePatientId, recordedAt, decision, recipient, expiry, deniedActor],
  )

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const consent = buildSharingConsent({
      id: `consent-${makeId()}`,
      patientId: activePatientId,
      ...consentDates(toIsoOrNow(timeEntered ? recordedAt : '')),
      decision,
      recipient,
      expiry: expiry || undefined,
      deniedActor: deniedActor.trim() || undefined,
    })
    recorder.record('Information-sharing consent recorded.', [consent])
  }

  return (
    <WorkflowForm
      title="Record the Patient's Sharing Decision"
      lede={
        <>
          Records what the patient has agreed may be shared, under{' '}
          <strong>Coordinate Handoffs</strong>. Declining is recorded as a decision about a named
          recipient rather than a blanket flag, which is what lets a handoff work out what it may
          carry instead of guessing.
        </>
      }
      fhirNote={
        <>
          Writes a <strong>Consent</strong> with native structures rather than SPiER-local codes,
          so any consent engine can compute a handoff: <code>provision.type</code> permit/deny is
          the decision, <code>provision.actor</code> the recipient, <code>provision.period</code>{' '}
          the expiry. There is deliberately no &ldquo;patient declined&rdquo; status. Declining is
          a deny provision, and the nested one expresses the harder real case, &ldquo;share with
          the clinic, but not with this named support person&rdquo;.
        </>
      }
      draft={draft}
      draftTitle="Live FHIR Consent"
      recorder={recorder}
      reads={['consents']}
      recorded={
        <>
          {consents.length > 1 && (
            <RecordedList title="Sharing decisions on this chart">
              {consents.map((c, idx) => {
                const consent = c as { id?: string; dateTime?: string }
                return (
                  <li key={consent.id ?? idx}>
                    {consent.dateTime ? formatDate(consent.dateTime) : 'undated'} ·{' '}
                    {displayFor(CONSENT_DECISIONS, consentDecision(c) ?? 'permit')}
                    {consentRecipient(c) ? ` · ${consentRecipient(c)}` : ''}
                  </li>
                )
              })}
            </RecordedList>
          )}
        </>
      }
    >
      {current && (() => {
        const { dateTime } = current as { dateTime?: string }
        return (
          <WorkflowHint>
            <strong>Current consent:</strong>{' '}
            {consentDecision(current) === 'deny' ? 'sharing declined' : 'sharing permitted'}
            {consentRecipient(current) ? ` · recipient: ${consentRecipient(current)}` : ''}
            {dateTime ? ` · recorded ${formatDate(dateTime)}` : ''}
            . Recording a new decision supersedes it.
          </WorkflowHint>
        )
      })()}

      <form className="workflow-form" onSubmit={handleSubmit}>
        <WorkflowField label="Decision">
          <select
            className="workflow-input"
            value={decision}
            onChange={e => setDecision(e.target.value)}
          >
            {CONSENT_DECISIONS.map(d => (
              <option key={d.code} value={d.code}>{d.display}</option>
            ))}
          </select>
        </WorkflowField>

        <WorkflowField label="Recipient (provider, team, or support person)">
          <input
            type="text"
            className="workflow-input"
            placeholder="e.g. Riverside Behavioral Health"
            value={recipient}
            onChange={e => setRecipient(e.target.value)}
          />
        </WorkflowField>

        <WorkflowField label="Recorded at">
          <input
            type="datetime-local"
            className="workflow-input"
            value={recordedAt}
            onChange={e => {
              setRecordedAt(e.target.value)
              setTimeEntered(true)
            }}
          />
        </WorkflowField>

        <WorkflowField label="Expires" optional="optional">
          <input
            type="date"
            className="workflow-input"
            value={expiry}
            onChange={e => setExpiry(e.target.value)}
          />
        </WorkflowField>

        <WorkflowField label="Specifically excluded person" optional="optional, someone the patient does not want told">
          <input
            type="text"
            className="workflow-input"
            placeholder="e.g. a named support person the patient does not want informed"
            value={deniedActor}
            onChange={e => setDeniedActor(e.target.value)}
          />
        </WorkflowField>

        <Button type="submit">Record consent</Button>
      </form>

    </WorkflowForm>
  )
}
