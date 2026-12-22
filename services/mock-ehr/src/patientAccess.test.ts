/**
 * A token bound to one patient reaches one patient's records, by every verb.
 *
 * Until 2026-12-22 the binding was checked on searches and on `Patient` reads
 * only. A chart token could read any other resource by id, whoever it belonged
 * to, and a PUT was checked against the body it carried rather than the record
 * it replaced, so naming its own patient in the body moved another patient's
 * record onto this chart.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import app from './app'
import { authHeaderFor, launchFor } from './__fixtures__/launch'
import { fakeStore } from './__fixtures__/store'
import { HELD_RESOURCES, type MockResource } from './fixtures'
import { mintLaunch } from './smart'

const BASE = 'https://mock-ehr.test'
const OWN = 'patient-011'
const FOREIGN = 'patient-001'

let auth: Record<string, string>
let worklist: Record<string, string>

beforeAll(async () => {
  auth = await authHeaderFor(BASE, OWN)
  const { accessToken } = await launchFor(BASE, {
    launch: await mintLaunch({ userScoped: true }, {}),
    scope: 'launch user/*.read',
  })
  worklist = { authorization: `Bearer ${accessToken}` }
})

type Env = ReturnType<typeof fakeStore>

const get = (path: string, headers: Record<string, string>, env: Env = fakeStore()) =>
  app.request(`${BASE}/fhir/${path}`, { headers }, env)

const send = (method: 'POST' | 'PUT', path: string, body: unknown, env: Env, headers = auth, vars = {}) =>
  app.request(
    `${BASE}/fhir/${path}`,
    { method, headers: { 'content-type': 'application/fhir+json', ...headers }, body: JSON.stringify(body) },
    { ...env, ...vars },
  )

const heldFor = (patientId: string) => HELD_RESOURCES.filter(h => h.patientId === patientId).map(h => h.resource)

function held(patientId: string, type: string): MockResource {
  const found = heldFor(patientId).find(r => r.resourceType === type)
  if (!found) throw new Error(`${patientId} holds no ${type}, so this test would check nothing`)
  return found
}

const urlOf = (r: MockResource) => `${r.resourceType}/${String(r.id)}`

describe('reading by id', () => {
  it('refuses every record of another patient, of every type', async () => {
    const foreign = HELD_RESOURCES.filter(h => h.patientId !== OWN).map(h => h.resource)
    expect(new Set(foreign.map(r => r.resourceType)).size).toBeGreaterThan(8)
    const served: string[] = []
    for (const r of foreign) {
      if ((await get(urlOf(r), auth)).status !== 403) served.push(urlOf(r))
    }
    expect(served).toEqual([])
  })

  it('still serves every record of its own patient', async () => {
    const own = heldFor(OWN)
    expect(own.length).toBeGreaterThan(5)
    for (const r of own) expect((await get(urlOf(r), auth)).status, urlOf(r)).toBe(200)
  })

  it('refuses a record another patient’s session wrote, and says nothing about it', async () => {
    const env = fakeStore()
    await env.state.add(FOREIGN, held(FOREIGN, 'Observation'))
    const res = await get('Observation/srv-1', auth, env)
    expect(res.status).toBe(403)
    expect(await res.text()).not.toContain(FOREIGN)
  })

  it('serves a worklist token, which may read across patients', async () => {
    expect((await get(urlOf(held(FOREIGN, 'Observation')), worklist)).status).toBe(200)
  })

  it('answers 404 for an id nobody holds', async () => {
    expect((await get('Observation/no-such-id', auth)).status).toBe(404)
  })
})

describe('updating', () => {
  it('refuses to replace another patient’s record with one naming its own', async () => {
    const env = fakeStore()
    const theirs = held(FOREIGN, 'EpisodeOfCare')
    const res = await send('PUT', urlOf(theirs), { ...theirs, patient: { reference: `Patient/${OWN}` } }, env)
    expect(res.status).toBe(403)
    expect(await env.state.list()).toEqual([])
    // The record is still where it was.
    const read = await get(urlOf(theirs), worklist, env)
    expect(((await read.json()) as { patient?: unknown }).patient).toEqual({ reference: `Patient/${FOREIGN}` })
  })

  it('refuses the same move with enforcement off, where no token says whose it is', async () => {
    const env = fakeStore()
    const theirs = held(FOREIGN, 'EpisodeOfCare')
    const body = { ...theirs, patient: { reference: `Patient/${OWN}` } }
    const res = await send('PUT', urlOf(theirs), body, env, {}, { MOCK_AUTH_ENFORCE: 'off' })
    expect(res.status).toBe(403)
    expect(await env.state.list()).toEqual([])
  })

  it('still updates its own patient’s record', async () => {
    const mine = held(OWN, 'EpisodeOfCare')
    expect((await send('PUT', urlOf(mine), mine, fakeStore())).status).toBe(200)
  })
})

describe('an appointment that names two patients', () => {
  /** This patient's appointment, with another patient added as a participant. */
  function shared(reference: string): MockResource {
    const mine = held(OWN, 'Appointment')
    return {
      ...mine,
      participant: [...(mine.participant as unknown[]), { actor: { reference }, status: 'accepted' }],
    }
  }

  it.each([`Patient/${FOREIGN}`, `${BASE}/fhir/Patient/${FOREIGN}`])(
    'is refused, or it would land on both charts (%s)',
    async (reference) => {
      const env = fakeStore()
      const { id, ...body } = shared(reference)
      expect((await send('POST', 'Appointment', body, env)).status).toBe(403)
      expect((await send('PUT', `Appointment/${String(id)}`, { id, ...body }, env)).status).toBe(403)
      expect(await env.state.list()).toEqual([])
    },
  )

  it('accepts one with someone who is not a patient on it', async () => {
    for (const reference of ['Practitioner/p1', 'urn:uuid:3f0c1a52-0000-4000-8000-000000000001']) {
      const { id: _id, ...body } = shared(reference)
      expect((await send('POST', 'Appointment', body, fakeStore())).status, reference).toBe(201)
    }
  })
})
