/**
 * @vitest-environment jsdom
 *
 * A recorder says "recorded" only when the EHR took it — asserted on the eleven
 * real views, because the defect was in each view's submit handler: until
 * 2026-12-22 every one set its success sentence in the line after the write
 * without waiting for the answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ComponentType } from 'react'
import type { SaveOutcome } from '@spier/core/lib/dataSource/failure'
import { buildSharingConsent } from '@spier/core/lib/handoffs'
import { buildEpisode, buildFlag, buildSafetyTask } from '@spier/core/lib/riskEpisode'
import { PatientContext, type PatientContextType } from '../context/PatientContext'
import { PresentationProvider } from '../context/PresentationProvider'
import { SurfaceLinksContext, type SurfaceLinks } from '../context/SurfaceLinksContext'
import { CaringContactView } from '../components/CaringContactView'
import { CrisisResourcesView } from '../components/CrisisResourcesView'
import { DischargePacketView } from '../components/DischargePacketView'
import { FollowUpAppointmentView } from '../components/FollowUpAppointmentView'
import { LethalMeansCounselingView } from '../components/LethalMeansCounselingView'
import { OutreachAttemptView } from '../components/OutreachAttemptView'
import { RiskEpisodeView } from '../components/RiskEpisodeView'
import { SafetyHandoffView } from '../components/SafetyHandoffView'
import { SafetyReferralView } from '../components/SafetyReferralView'
import { SafetyTaskView } from '../components/SafetyTaskView'
import { SharingConsentView } from '../components/SharingConsentView'

const LANDED: SaveOutcome = { landed: true, failure: null }
const REFUSED: SaveOutcome = { landed: false, failure: { kind: 'save-failed', detail: 'HTTP 422' } }
const addArtifact = vi.fn<PatientContextType['addArtifact']>()

afterEach(() => {
  cleanup()
  addArtifact.mockReset()
})
Element.prototype.scrollIntoView = () => {}

const LINKS: SurfaceLinks = {
  parent: { label: 'Patient Chart', href: '/patient/record' },
  chartHref: '/patient/record',
  registryHref: null,
  launchHref: () => null,
}

const EPISODE = buildEpisode({
  id: 'episode-1',
  patientId: 'patient-001',
  entryReason: 'clinical-judgment',
  startDate: '2026-12-01',
})
const FLAG = buildFlag({ id: 'flag-1', patientId: 'patient-001', startDate: '2026-12-01' })

function tree(View: ComponentType, chart: Partial<PatientContextType> = {}) {
  const value = {
    addArtifact,
    activePatientId: 'patient-001',
    isSmartSession: false,
    isSmartConnected: false,
    responses: [],
    observations: [],
    carePlans: [],
    communications: [],
    procedures: [],
    conditions: [],
    episodes: [],
    flags: [],
    tasks: [],
    encounters: [],
    documentReferences: [],
    serviceRequests: [],
    appointments: [],
    consents: [],
    riskAlerts: [],
    ...chart,
  } as unknown as PatientContextType
  return (
    <MemoryRouter>
      <PresentationProvider initialMode="ehr">
        <PatientContext.Provider value={value}>
          <SurfaceLinksContext.Provider value={LINKS}>
            <View />
          </SurfaceLinksContext.Provider>
        </PatientContext.Provider>
      </PresentationProvider>
    </MemoryRouter>
  )
}

const submit = () => fireEvent.submit(document.querySelector('form')!)
const success = () => document.querySelector('.notice--success')
const saved = () => addArtifact.mock.calls.map(([r]) => r.resourceType)

const RECORDERS: Array<[string, ComponentType, Partial<PatientContextType>?]> = [
  ['caring contact', CaringContactView],
  ['crisis resources', CrisisResourcesView],
  ['discharge packet', DischargePacketView],
  ['follow-up appointment', FollowUpAppointmentView],
  ['lethal-means counseling', LethalMeansCounselingView],
  ['outreach attempt', OutreachAttemptView],
  // With one open: the form that needs no trigger picked first.
  ['risk episode', RiskEpisodeView, { episodes: [EPISODE], flags: [FLAG] }],
  ['safety handoff', SafetyHandoffView],
  ['safety referral', SafetyReferralView],
  ['safety task', SafetyTaskView],
  ['sharing consent', SharingConsentView],
]

describe.each(RECORDERS)('%s', (_name, View, chart) => {
  it('claims nothing until the EHR answers, then says it was recorded', async () => {
    let answer!: (outcome: SaveOutcome) => void
    addArtifact.mockImplementationOnce(() => new Promise(resolve => (answer = resolve)))
    addArtifact.mockResolvedValue(LANDED)
    render(tree(View, chart))
    submit()

    await screen.findByText('Saving…')
    expect(success()).toBeNull()
    expect(document.querySelector('fieldset')!.disabled).toBe(true)
    // A second press while the first is in flight writes nothing more.
    submit()
    expect(addArtifact).toHaveBeenCalledTimes(1)

    answer(LANDED)
    await waitFor(() => expect(success()).not.toBeNull())
  })

  it('says a refused entry was not saved', async () => {
    addArtifact.mockResolvedValue(REFUSED)
    render(tree(View, chart))
    submit()

    await screen.findByText('Not saved to the EHR.')
    expect(success()).toBeNull()
    expect(addArtifact).toHaveBeenCalledTimes(1)
  })
})

describe('what a refusal leaves behind', () => {
  it('keeps what was typed, and clears it once the entry lands', async () => {
    addArtifact.mockResolvedValueOnce(REFUSED).mockResolvedValue(LANDED)
    render(tree(CaringContactView))
    const note = () => screen.getByLabelText<HTMLTextAreaElement>(/Internal note/)
    fireEvent.change(note(), { target: { value: 'asked for letters' } })
    submit()

    await screen.findByText('Not saved to the EHR.')
    expect(note().value).toBe('asked for letters')

    submit()
    await waitFor(() => expect(success()).not.toBeNull())
    expect(note().value).toBe('')
  })

  it('does not clear the banner over an episode the EHR would not close', async () => {
    addArtifact.mockResolvedValue(REFUSED)
    render(tree(RiskEpisodeView, { episodes: [EPISODE], flags: [FLAG] }))
    submit()

    await screen.findByText('Not saved to the EHR.')
    expect(saved()).toEqual(['EpisodeOfCare'])
  })

  it('sends only the part that did not land when the rest is saved', async () => {
    addArtifact
      .mockResolvedValueOnce(LANDED)
      .mockResolvedValueOnce(REFUSED)
      .mockResolvedValue(LANDED)
    render(tree(RiskEpisodeView, { episodes: [EPISODE], flags: [FLAG] }))
    submit()

    await screen.findByText('Saved to the chart, but not everything.')
    expect(success()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save the rest' }))

    await waitFor(() => expect(success()).not.toBeNull())
    expect(saved()).toEqual(['EpisodeOfCare', 'Flag', 'Flag'])
  })

  it('still reports a lost link after the rest is saved', async () => {
    addArtifact
      .mockResolvedValueOnce({ landed: true, failure: { kind: 'partly-saved', detail: 'HTTP 403' } })
      .mockResolvedValueOnce(REFUSED)
      .mockResolvedValue(LANDED)
    render(tree(RiskEpisodeView, { episodes: [EPISODE], flags: [FLAG] }))
    submit()
    fireEvent.click(await screen.findByRole('button', { name: 'Save the rest' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save the rest' })).toBeNull())
    await screen.findByText('Saved to the chart, but not everything.')
    expect(success()).toBeNull()
  })

  it('reports a refused change made from the list, not only from the form', async () => {
    addArtifact.mockResolvedValue(REFUSED)
    const task = buildSafetyTask({
      id: 'task-1',
      patientId: 'patient-001',
      episodeId: 'episode-1',
      taskType: 'reassessment-due',
      escalationTriggers: [],
      authoredOn: '2026-12-01T12:00:00Z',
    })
    render(tree(SafetyTaskView, { episodes: [EPISODE], tasks: [task] }))
    fireEvent.click(screen.getByRole('button', { name: 'Mark complete' }))

    await screen.findByText('Not saved to the EHR.')
  })
})

it('an answer for one patient is not reported on the next patient’s form', async () => {
  let answer!: (outcome: SaveOutcome) => void
  addArtifact.mockImplementationOnce(() => new Promise(resolve => (answer = resolve)))
  const { rerender } = render(tree(CaringContactView))
  submit()
  await screen.findByText('Saving…')

  rerender(tree(CaringContactView, { activePatientId: 'patient-002' }))
  expect(screen.queryByText('Saving…')).toBeNull()
  answer(LANDED)
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(success()).toBeNull()
})

/**
 * The packet's date is the discharge moment the follow-up measures count from,
 * so it is the time the clinician gave. It used to be a day at an invented noon
 * UTC, which put a safety plan finished that afternoon after the discharge.
 *
 * Pinned to New York in the evening, where the UTC day is already tomorrow: in
 * UTC a mix-up of the two days cannot show.
 */
describe('when a discharge packet was assembled', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'America/New_York')
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-07-21T01:30:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  const assembledAt = () => screen.getByLabelText<HTMLInputElement>('Assembled at')
  const savedDate = () => (addArtifact.mock.calls[0][0] as { date?: string }).date
  const consentEnding = (expiry: string) =>
    buildSharingConsent({
      id: 'consent-1',
      patientId: 'patient-001',
      dateTime: '2026-07-01T15:00:00Z',
      decision: 'permit',
      recipient: 'Riverside BH',
      expiry,
    })

  it('is now unless the clinician says otherwise', async () => {
    addArtifact.mockResolvedValue(LANDED)
    render(tree(DischargePacketView))
    expect(assembledAt().value).toBe('2026-07-20T21:30')
    submit()
    await waitFor(() => expect(success()).not.toBeNull())
    expect(savedDate()).toBe('2026-07-21T01:30:00.000Z')
  })

  it('is the time entered, to the minute', async () => {
    addArtifact.mockResolvedValue(LANDED)
    render(tree(DischargePacketView))
    fireEvent.change(assembledAt(), { target: { value: '2026-07-20T16:45' } })
    submit()
    await waitFor(() => expect(success()).not.toBeNull())
    expect(savedDate()).toBe('2026-07-20T20:45:00.000Z')
  })

  it('honours a sharing consent through the evening of its last day', () => {
    render(tree(DischargePacketView, { consents: [consentEnding('2026-07-20')] }))
    expect(screen.queryByText(/the sharing consent has expired/)).toBeNull()
    expect(screen.getByText('Sharing permitted')).toBeTruthy()
  })

  it('withholds once that day is over', () => {
    render(tree(DischargePacketView, { consents: [consentEnding('2026-07-19')] }))
    expect(screen.getByText(/the sharing consent has expired/)).toBeTruthy()
  })

  it('lists an evening packet under the day it was assembled', () => {
    const packet = { resourceType: 'DocumentReference', id: 'p1', date: '2026-07-21T01:30:00Z' }
    render(
      tree(DischargePacketView, {
        documentReferences: [packet] as unknown as PatientContextType['documentReferences'],
      }),
    )
    expect(screen.getByText(/Jul 20, 2026/)).toBeTruthy()
  })
})

/** Same evening in New York, for the same reason as the packet above. */
describe('when a sharing decision was recorded', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'America/New_York')
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-07-21T01:30:00Z') })
    addArtifact.mockResolvedValue(LANDED)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  const recordedAt = () => screen.getByLabelText<HTMLInputElement>('Recorded at')
  const written = (n: number) =>
    addArtifact.mock.calls[n][0] as { dateTime?: string; provision?: { period?: { start?: string } } }

  it('is the time entered, and takes effect on the clinician\'s day', async () => {
    render(tree(SharingConsentView))
    expect(recordedAt().value).toBe('2026-07-20T21:30')
    fireEvent.change(recordedAt(), { target: { value: '2026-07-20T20:45' } })
    submit()
    await waitFor(() => expect(success()).not.toBeNull())
    expect(written(0).dateTime).toBe('2026-07-21T00:45:00.000Z')
    expect(written(0).provision?.period?.start).toBe('2026-07-20')
  })

  it('dates a second decision from the same open form after the first', async () => {
    render(tree(SharingConsentView))
    submit()
    await waitFor(() => expect(success()).not.toBeNull())
    vi.setSystemTime(new Date('2026-07-21T01:30:20Z'))
    submit()
    await waitFor(() => expect(addArtifact).toHaveBeenCalledTimes(2))
    expect(written(0).dateTime).toBe('2026-07-21T01:30:00.000Z')
    expect(written(1).dateTime).toBe('2026-07-21T01:30:20.000Z')
  })
})
