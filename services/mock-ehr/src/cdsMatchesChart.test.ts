/**
 * The host's CDS cards and SPiER's own chart, compared for every demo patient.
 *
 * Both sides are the real thing: this host's `POST /_admin/cds` calling the
 * real CDS service's card logic, and the app's own reads (`SLICE_READS`) answered by this
 * host's FHIR API. The guide tells readers the two cannot disagree; until
 * 2026-12-22 they did for three patients, because the service asked for
 * completed forms only and the chart reads the whole record.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { buildCdsCards } from '@spier/core/lib/cdsHooks'
import type { Card } from '@spier/core/lib/cdsHooks/types'
import { SLICE_READS } from '@spier/core/lib/dataSource/chartReads'
import { assembleSlice, emptyBuckets } from '@spier/core/lib/dataSource/chartSlice'
import type { FhirResource } from '@spier/core/types/fhir'
import app from './app'
// The service's card logic, not its Hono app: that needs `services/cds`'s own
// node_modules, which this service's CI job does not install.
import { buildPatientViewResponse } from '../../cds/src/service'
import { fakeStore } from './__fixtures__/store'
import { DEMO_PATIENTS } from './fixtures'

const BASE = 'http://host.test'
const LAUNCH = 'https://clinical.test/'

/** Everything a clinician can see on a card; `uuid` is minted per call. */
const shown = (cards: Card[]) => cards.map(({ uuid: _uuid, ...card }) => card)

function hostEnv() {
  return {
    ...fakeStore(),
    MOCK_AUTH_ENFORCE: 'off',
    CDS: {
      fetch: async (_url: string, init: RequestInit) => {
        const result = buildPatientViewResponse(JSON.parse(String(init.body)), { smartLaunchUrl: LAUNCH })
        return result.ok ? Response.json(result.response) : Response.json(result, { status: 412 })
      },
    },
  }
}

async function hostCards(env: ReturnType<typeof hostEnv>, patientId: string): Promise<Card[]> {
  const res = await app.request(`${BASE}/_admin/cds`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ hook: 'patient-view', hookInstance: 'x', context: { patientId } }),
  }, env)
  expect(res.status).toBe(200)
  return (await res.json<{ cards: Card[] }>()).cards
}

async function chartCards(env: ReturnType<typeof hostEnv>, patientId: string): Promise<Card[]> {
  const buckets = emptyBuckets()
  for (const read of SLICE_READS) {
    const res = await app.request(`${BASE}/fhir/${read.type}?patient=${patientId}${read.params}`, {}, env)
    expect(res.status, `${read.type}${read.params}`).toBe(200)
    const bundle = await res.json<{ entry: Array<{ resource: FhirResource }> }>()
    buckets[read.key] = bundle.entry.map(e => e.resource)
  }
  return buildCdsCards({
    record: assembleSlice(buckets),
    isToolEnabled: () => true,
    smartLaunch: { launchUrl: LAUNCH },
  })
}

describe('the host’s cards and the chart agree', () => {
  it('has the whole demo population to compare', () => {
    expect(DEMO_PATIENTS.length).toBe(14)
  })

  it.each(DEMO_PATIENTS.map(p => p.id))('%s', async (patientId) => {
    const env = hostEnv()
    const cards = await hostCards(env, patientId)
    expect(shown(cards)).toEqual(shown(await chartCards(env, patientId)))
  })

  describe('after something is written', () => {
    const PATIENT = 'patient-002'
    let env: ReturnType<typeof hostEnv>
    afterEach(async () => {
      expect(shown(await hostCards(env, PATIENT))).toEqual(shown(await chartCards(env, PATIENT)))
    })

    const cssrs = (over: Record<string, unknown> = {}) => ({
      resourceType: 'QuestionnaireResponse',
      status: 'completed',
      questionnaire: 'http://thespierproject.org/fhir/Questionnaire/C-SSRS-Screener',
      subject: { reference: `Patient/${PATIENT}` },
      authored: new Date().toISOString(),
      item: ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'].map(linkId => ({ linkId, answer: [{ valueBoolean: true }] })),
      ...over,
    })

    it('a form whose results never reached the chart still counts', async () => {
      env = hostEnv()
      await env.state.add(PATIENT, cssrs())
      const cards = await hostCards(env, PATIENT)
      expect(cards.some(c => c.indicator === 'critical')).toBe(true)
      // The problem-list prompt reads the same risk the other cards do.
      expect(cards.some(c => c.extension?.['spier-card-id'] === 'cds-problem-list-guidance')).toBe(true)
    })

    it('a retracted form does not', async () => {
      env = hostEnv()
      await env.state.add(PATIENT, cssrs({ status: 'entered-in-error' }))
      const cards = await hostCards(env, PATIENT)
      expect(cards.length).toBeGreaterThan(0)
      expect(cards.some(c => c.indicator === 'critical')).toBe(false)
    })
  })

  it('a patient with nothing on file is told to be screened, not nothing', async () => {
    const cards = await hostCards(hostEnv(), 'patient-002')
    expect(cards.filter(c => c.extension?.['spier-primary'])).toHaveLength(1)
  })
})
