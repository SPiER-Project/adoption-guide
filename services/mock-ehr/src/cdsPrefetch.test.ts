/**
 * What this host tells the CDS service about a chart. What the service makes of
 * it, beside what the app shows, is `cdsMatchesChart.test.ts`.
 *
 * ⚠️ The defects this guards were all invisible from either side alone: a valid
 * signed request and valid cards, about a fixture (audit §1.14) or about the
 * forms without the care plans.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import app from './app'
import { fakeStore, type FakeStoreBinding } from './__fixtures__/store'
import { patientViewPrefetch, type PrefetchBundle } from './cdsPrefetch'
import { servableFor } from './fhirResponses'
import { DEMO_PATIENTS, HELD_RESOURCES, type MockResource } from './fixtures'
// The service's OWN discovery document: the prefetch is a contract between two
// Workers, so the honest comparison is against the other side of it.
import { PATIENT_VIEW_SERVICE } from '../../cds/src/service'

const BASE = 'http://host.test'
/** Five completed responses in the fixtures. */
const RICH = 'patient-011'
/** Nothing at all on file. */
const EMPTY = 'patient-002'

type Prefetch = Record<string, PrefetchBundle>

interface HookBody {
  hook: string
  context?: { patientId?: string }
  prefetch?: Record<string, unknown>
}

function qr(patientId: string, over: Partial<MockResource> = {}): MockResource {
  return {
    resourceType: 'QuestionnaireResponse',
    status: 'completed',
    subject: { reference: `Patient/${patientId}` },
    authored: '2026-09-21T10:00:00.000Z',
    ...over,
  }
}

const prefetchFor = async (patientId: string, env: Partial<FakeStoreBinding> = {}) =>
  patientViewPrefetch(patientId, await servableFor({ env }), `${BASE}/fhir`)
const forms = (p: Prefetch) => p.questionnaireResponses.entry.map(e => e.resource)

describe('patientViewPrefetch', () => {
  it('answers every query the service publishes, with a searchset Bundle', async () => {
    for (const patientId of [RICH, EMPTY]) {
      const prefetch = await prefetchFor(patientId)
      expect(Object.keys(prefetch)).toEqual(Object.keys(PATIENT_VIEW_SERVICE.prefetch!))
      for (const bundle of Object.values(prefetch)) {
        expect(bundle).toMatchObject({ resourceType: 'Bundle', type: 'searchset', total: bundle.entry.length })
      }
    }
  })

  it('finds something under every one of them, across the demo patients', async () => {
    // A misspelled category or patient link would come back empty for everyone.
    // No demo patient holds a means-safety result, so one is written.
    const env = fakeStore()
    await env.state.add(EMPTY, {
      resourceType: 'Observation',
      subject: { reference: `Patient/${EMPTY}` },
      category: [{ coding: [{ code: 'procedure' }] }],
    })
    const all = await Promise.all(DEMO_PATIENTS.map(p => prefetchFor(p.id, env)))
    for (const key of Object.keys(PATIENT_VIEW_SERVICE.prefetch!)) {
      expect(all.some(prefetch => prefetch[key].total > 0), key).toBe(true)
    }
  })

  it('carries the fixtures AND what the panel wrote', async () => {
    const env = fakeStore()
    const held = HELD_RESOURCES
      .filter(h => h.patientId === RICH && h.resource.resourceType === 'QuestionnaireResponse')
      .map(h => h.resource.id)
    const written = await env.state.add(RICH, qr(RICH))
    const ids = forms(await prefetchFor(RICH, env)).map(r => r.id)
    expect(held.length).toBeGreaterThan(1)
    expect([...ids].sort()).toEqual([...held, written.id].sort())
  })

  it('leaves another patient’s record out', async () => {
    const env = fakeStore()
    await env.state.add(RICH, qr(RICH))
    expect(Object.values(await prefetchFor(EMPTY, env)).every(b => b.total === 0)).toBe(true)
  })

  it('sends a retracted form, so the service can tell it was retracted', async () => {
    const env = fakeStore()
    await env.state.add(EMPTY, qr(EMPTY, { status: 'entered-in-error' }))
    expect(forms(await prefetchFor(EMPTY, env)).map(r => r.status)).toEqual(['entered-in-error'])
  })

  it('lets a write replace the fixture at its id, rather than sending both', async () => {
    const env = fakeStore()
    const id = HELD_RESOURCES
      .find(h => h.patientId === RICH && h.resource.resourceType === 'QuestionnaireResponse')!
      .resource.id as string
    await env.state.upsert(RICH, qr(RICH, { id, authored: '2026-09-21T23:00:00.000Z' }))
    const matches = forms(await prefetchFor(RICH, env)).filter(r => r.id === id)
    expect(matches.map(r => r.authored)).toEqual(['2026-09-21T23:00:00.000Z'])
  })
})

describe('POST /_admin/cds — the outbound body', () => {
  const realFetch = globalThis.fetch
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ cards: [] }), { headers: { 'content-type': 'application/json' } }),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch
  })
  afterEach(() => { globalThis.fetch = realFetch })

  async function invoke(env: FakeStoreBinding, body: HookBody) {
    const res = await app.request(
      `${BASE}/_admin/cds`,
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
      env,
    )
    const [, init] = (fetchMock.mock.calls[0] ?? []) as [string, RequestInit]
    return { res, sent: JSON.parse(String(init.body)) as HookBody }
  }

  const patientView = (patientId: string): HookBody => ({ hook: 'patient-view', context: { patientId } })

  it('carries the written record, and is otherwise the hook it was given', async () => {
    const env = fakeStore()
    const written = await env.state.add(EMPTY, qr(EMPTY))
    const { sent } = await invoke(env, patientView(EMPTY))
    expect(forms(sent.prefetch as Prefetch).map(r => r.id)).toEqual([written.id])
    expect(sent).toMatchObject(patientView(EMPTY))
  })

  it('replaces what the CALLER supplied under those keys, and keeps its other keys', async () => {
    // The prefetch is the EHR's statement about its own record, not the page's.
    const { sent } = await invoke(fakeStore(), {
      ...patientView(EMPTY),
      prefetch: { carePlans: { total: 99 }, somethingElse: { id: 'left-alone' } },
    })
    expect(sent.prefetch!.carePlans).toMatchObject({ total: 0, entry: [] })
    expect(sent.prefetch!.somethingElse).toEqual({ id: 'left-alone' })
  })

  it('passes a hook with no patient straight through', async () => {
    // A malformed body is the service's to answer, not this host's.
    const { res, sent } = await invoke(fakeStore(), { hook: 'patient-view' })
    expect(res.status).toBe(200)
    expect(sent.prefetch).toBeUndefined()
  })
})
