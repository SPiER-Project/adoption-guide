/**
 * @vitest-environment jsdom
 *
 * A record the EHR refuses is never shown as a record the patient does not have.
 *
 * The real provider and the real `SmartDataSource`, over a client that serves a
 * demo patient's chart and answers chosen searches with fhirclient's own 403.
 * Each page is read twice, with the whole chart and with the refusal, so an
 * assertion cannot pass because the demo patient never had the record.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { render, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import HttpError from 'fhirclient/HttpError'
import { populationScenariosAsOf, POPULATION_PATIENTS } from '@spier/demo-population'
import { SmartPatientProvider } from '@spier/app-shell/context/SmartPatientProvider'
import { SmartContext, type SmartContextType } from '@spier/app-shell/context/SmartContext'
import { usePatient } from '@spier/tool-views/context/PatientContext'
import { SurfaceLinksContext } from '@spier/tool-views/context/SurfaceLinksContext'
import { PATIENT_SLICE_FHIR_BUCKETS } from '@spier/core/lib/sliceBuckets'
import type { SmartClient } from '@spier/core/types/smartClient'
import type { FhirResource } from '@spier/core/types/fhir'
import { CLINICAL_SURFACE_LINKS } from '../surfaceLinks'

vi.mock('@spier/tool-views/context/PresentationContext', () => ({
  usePresentation: () => ({ chromeMode: 'ehr', hostDrawsPatientBanner: false }),
}))
vi.mock('../context/ToolConfigContext', () => ({
  useToolConfig: () => ({ isToolEnabled: () => true }),
}))
Element.prototype.scrollTo = () => {}
window.scrollTo = () => {}
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver

const { PatientChart } = await import('./PatientChart')
const { PatientOnFile } = await import('./PatientOnFile')
const { PopulationView } = await import('./PopulationView')
const { PopulationAlerts } = await import('./PopulationAlerts')
const { MeasureDashboard } = await import('./MeasureDashboard')
const { RiskEpisodeView } = await import('@spier/tool-views/components/RiskEpisodeView')

beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const SCENARIOS = populationScenariosAsOf()

/** Everything on a demo patient's chart, each resource pointing at its patient. */
function chartOf(id: string): FhirResource[] {
  const s = SCENARIOS[id]
  if (!s) return []
  const subject = { reference: `Patient/${id}` }
  const buckets = Object.keys(PATIENT_SLICE_FHIR_BUCKETS) as Array<keyof typeof PATIENT_SLICE_FHIR_BUCKETS>
  const resources: FhirResource[] = [
    ...s.responses.map(r => r.resource),
    ...buckets.flatMap((key): FhirResource[] => s[key] ?? []),
  ]
  return resources.map(r => ({ ...r, subject, patient: subject, for: subject }))
}

/** `patientId` null is a worklist launch over the whole demo population. */
function clientRefusing(types: string[], patientId: string | null): SmartClient {
  const request = async (arg: unknown) => {
    const url = String(arg)
    const type = url.split('?')[0]
    if (types.includes(type)) {
      throw await new HttpError(new Response('{}', { status: 403, statusText: 'Forbidden' })).parse()
    }
    if (url === 'Patient') return POPULATION_PATIENTS.map(p => ({ resourceType: 'Patient', id: p.id }))
    // One Observation read is enough: the slice drops what both would return.
    if (url.includes('category=procedure')) return []
    const ids = decodeURIComponent(/patient=([^&]*)/.exec(url)?.[1] ?? '').split(',')
    return ids.flatMap(chartOf).filter(r => r.resourceType === type)
  }
  return { patient: { id: patientId ?? undefined }, request } as unknown as SmartClient
}

function Settled() {
  return <i data-loading={String(usePatient().isSliceLoading)} />
}

async function textOf(page: React.ReactElement, refused: string[], patientId: string | null = 'patient-001') {
  const smart: SmartContextType = {
    client: clientRefusing(refused, patientId),
    patient: patientId ? { id: patientId, name: 'Test Patient' } : null,
    error: null,
    setSmartData: () => {},
    setError: () => {},
  }
  const { container, unmount } = render(
    <MemoryRouter>
      <SmartContext.Provider value={smart}>
        <SmartPatientProvider>
          <SurfaceLinksContext.Provider value={CLINICAL_SURFACE_LINKS}>{page}<Settled /></SurfaceLinksContext.Provider>
        </SmartPatientProvider>
      </SmartContext.Provider>
    </MemoryRouter>,
  )
  // A chart has settled when the provider says so; a caseload, once it has its rows.
  await waitFor(() =>
    patientId
      ? expect(container.querySelector('[data-loading="false"]')).not.toBeNull()
      : expect(container.textContent).toMatch(/of 14 patients|over 14 patients|\d+ urgent/),
  )
  const text = container.textContent ?? ''
  unmount()
  return text
}

describe('on the chart', () => {
  it('keeps recommending the safety plan, and says one may be on file', async () => {
    const whole = await textOf(<PatientChart />, [])
    expect(whole).not.toContain('could not be read')
    expect(whole).not.toMatch(/collaborative safety plan/i)

    const partial = await textOf(<PatientChart />, ['CarePlan'])
    expect(partial).toMatch(/collaborative safety plan/i)
    expect(partial).toContain('Part of this chart could not be read.')
    expect(partial).toMatch(/Safety plans could not be read from the EHR, so (this|some of this) may already be done/)
  })

  it('does not call a chart empty, or clear, on the strength of a refused read', async () => {
    expect(await textOf(<PatientChart />, [], 'nothing-on-file')).toContain('This chart is empty.')
    expect(await textOf(<PatientChart />, ['EpisodeOfCare'], 'nothing-on-file')).not.toContain('This chart is empty.')

    const clear = await textOf(<PatientChart />, ['Communication'], 'patient-012')
    expect(clear).toContain('Nothing is due')
    expect(clear).toContain('something may be due that is not shown here')
  })

  it('recommends no first screen when the chart itself was refused', async () => {
    const text = await textOf(<PatientChart />, ['QuestionnaireResponse'])
    expect(text).toContain('The EHR refused access.')
    expect(text).toContain('What is due could not be checked')
    expect(text).not.toContain('No suicide-risk screen on file')
  })

  it('names the gap on what is on file, and on the form that depends on it', async () => {
    expect(await textOf(<PatientOnFile />, ['Appointment'])).toContain('Follow-up visits did not load')
    expect(await textOf(<RiskEpisodeView />, ['EpisodeOfCare'])).toContain('Care episodes did not load')
    // A form that neither shows nor uses the refused record is left alone.
    expect(await textOf(<RiskEpisodeView />, ['Appointment'])).not.toContain('did not load')
  })
})

describe('on the caseload', () => {
  it('shows "could not be read" where it would have said none', async () => {
    const whole = await textOf(<PopulationView />, [], null)
    expect(whole).not.toContain('ould not be read')
    expect(whole).toContain('No open episode')

    const partial = await textOf(<PopulationView />, ['EpisodeOfCare', 'CarePlan'], null)
    expect(partial).toContain('Some records could not be read.')
    expect(partial).toContain('Safety plans and care episodes did not load for some or all patients.')
    expect(partial).toContain('Episode: could not be read')
    expect(partial).not.toContain('No open episode')
  })

  it('lists a patient whose chart was refused without saying they were never screened', async () => {
    const text = await textOf(<PopulationView />, ['QuestionnaireResponse'], null)
    expect(text).toContain('14 of 14 charts did not load')
    expect(text).toContain('14 of 14 patients shown')
    expect(text).not.toContain('Nothing is due')
    expect(text).not.toContain('No suicide-risk screen on file')
    expect(text).not.toContain('No alerts outstanding')
  })

  it('warns above the alerts and the measures, which count what is missing', async () => {
    for (const page of [<PopulationAlerts key="a" />, <MeasureDashboard key="m" />]) {
      expect(await textOf(page, [], null)).not.toContain('Some records could not be read.')
      expect(await textOf(page, ['CarePlan'], null)).toContain('Some records could not be read.')
    }
  })
})
