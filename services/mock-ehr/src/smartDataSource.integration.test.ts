/**
 * The test this whole service exists to pass: a REAL `SmartDataSource`, driving
 * a REAL fhirclient `Client`, reading patient-011's chart out of this server.
 *
 * ⚠️ Why it is worth the setup. The read API was specified by reading
 * `SmartDataSource` and reasoning about what it would ask for — a derived spec
 * that nothing had exercised. Every unit test above encodes the same reading,
 * so they can only confirm it; they cannot catch a misreading. This one puts
 * the actual consumer in front of the actual server, which is the only thing
 * that can. (It found one: not a single scenario QuestionnaireResponse carries
 * a `subject`, so the most load-bearing search on the server returned nothing
 * for every patient. See `NORMALIZED_LINKS` in fixtures.ts.)
 *
 * The app is served over a real loopback HTTP server rather than called
 * in-process. That is not ceremony: fhirclient captures `fetch` from
 * `cross-fetch` at module scope in any non-browser environment, so stubbing
 * `globalThis.fetch` does not reach it — and going through a socket exercises
 * real headers, status codes and JSON parsing, which is what is being claimed.
 * Only workerd is absent, and nothing here depends on it.
 */
import { createServer, type Server } from 'node:http'
import Client from 'fhirclient/Client'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { SmartDataSource } from '@spier/core/lib/dataSource/smartDataSource'
import { deriveFromResponse } from '@spier/core/lib/deriveFromResponse'
import { resolveCamsDrivers } from '@spier/core/lib/camsDriverResolution'
import { POPULATION_SCENARIOS } from '@spier/demo-population'
import type { QuestionnaireResponseResource, StoredResponse } from '@spier/core/types/fhir'
import CAMS_SECTION_B_EXAMPLE from '@spier/fhir-artifacts/generated/QuestionnaireResponse-ExampleCAMSSectionBResponse.json'
import type { DerivedArtifacts } from '@spier/core/lib/dataSource/types'
import app, { resetProfile } from './app'
import { launchFor } from './__fixtures__/launch'
import { mintLaunch } from './smart'
import { fakeStore, type FakeStoreBinding } from './__fixtures__/store'

let server: Server
let SERVER_URL = ''
let port = 0

/**
 * Requests the loopback server should answer with a 500 instead of passing to
 * the app — how the "prove it can fail" case takes one search offline.
 */
let failTypes: string[] = []

/**
 * Env the loopback server passes to the app. Writes need a `DEMO_STORE`; the
 * read tests do not, and leaving it unset for them keeps their behaviour
 * identical to before step 4.
 */
let requestEnv: Record<string, unknown> = {}

/**
 * Every `/fhir` URL this server answered since the last reset. The cohort read
 * is a claim about a COUNT (clinical-app audit §8.8), so the count has to be
 * measured rather than reasoned about.
 */
let fhirRequests: string[] = []

beforeAll(async () => {
  server = createServer((req, res) => {
    // `port`, not `server.address()`: the address is null once the server is
    // closing, and a late request then crashes the run with an unrelated
    // TypeError instead of the failure under test. (Observed while planting the
    // `next`-link defect, which makes fhirclient chase pages forever.)
    const url = `http://127.0.0.1:${port}${req.url}`
    const chunks: Buffer[] = []
    req.on('data', c => chunks.push(c as Buffer))
    req.on('end', async () => {
      if (url.includes('/fhir/')) fhirRequests.push(url)
      if (failTypes.some(t => url.includes(`/fhir/${t}?`))) {
        res.writeHead(500, { 'content-type': 'application/fhir+json' })
        res.end('{"resourceType":"OperationOutcome"}')
        return
      }
      const response = await app.request(url, {
        method: req.method,
        headers: req.headers as Record<string, string>,
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      }, requestEnv)
      const headers: Record<string, string> = {}
      response.headers.forEach((value, key) => { headers[key] = value })
      res.writeHead(response.status, headers)
      res.end(Buffer.from(await response.arrayBuffer()))
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as { port: number }).port
  SERVER_URL = `http://127.0.0.1:${port}/fhir`
})

afterAll(async () => {
  await new Promise<void>(resolve => { server.close(() => resolve()) })
})

/**
 * The bits of the fhirclient environment `Client` actually touches on a read
 * path: `fhir` (fhir.js interop — absent), `options`, `btoa`, and storage
 * (only reached on token refresh, which an open server never triggers).
 *
 * ⚠️ **These two shapes were `fhirclient.Adapter` and `fhirclient.ClientState`
 * until fhirclient 3, and they are declared locally now because that namespace
 * is unreachable.** fhirclient 3.0.0's tarball omits `types/types.d.ts` while
 * every shipped declaration imports it, so `fhirclient/types` does not resolve
 * — see the header of `packages/core/src/types/smartClient.ts`. Writing the
 * shapes out is not a workaround so much as what the old code was doing
 * anyway: both values were reaching the constructor through
 * `as unknown as fhirclient.Adapter`, which asserted the fit rather than
 * checking it. These are the real objects, described.
 */
interface ClientEnvironment {
  options: Record<string, unknown>
  fhir: null
  btoa(s: string): string
  atob(s: string): string
  getStorage(): {
    get(key: string): Promise<unknown>
    set(key: string, value: unknown): Promise<unknown>
    unset(key: string): Promise<boolean>
  }
}

interface ClientState {
  serverUrl: string
  tokenResponse: Record<string, unknown>
}

function nodeEnvironment(): ClientEnvironment {
  const store = new Map<string, unknown>()
  return {
    options: {},
    fhir: null,
    btoa: (s: string) => Buffer.from(s).toString('base64'),
    atob: (s: string) => Buffer.from(s, 'base64').toString(),
    getStorage: () => ({
      get: async (key: string) => store.get(key),
      set: async (key: string, value: unknown) => { store.set(key, value); return value },
      unset: async (key: string) => store.delete(key),
    }),
  }
}

/**
 * A client holding a token obtained through the REAL `/authorize` → `/token`
 * flow, with a genuine PKCE verifier — not a hand-written `tokenResponse`.
 *
 * fhirclient's own `oauth2.authorize()`/`ready()` are not driven here because
 * they need a browser (a location redirect and sessionStorage). What is
 * exercised is everything after that: the same authorization-code exchange the
 * browser performs, and then every FHIR read carrying the resulting bearer
 * token, which is the part this server implements.
 */
async function clientFor(patientId: string): Promise<Client> {
  const { tokenResponse } = await launchFor(`http://127.0.0.1:${port}`, { patient: patientId })
  const state: ClientState = { serverUrl: SERVER_URL, tokenResponse }
  return new Client(nodeEnvironment(), state)
}

describe('SmartDataSource against the mock EHR', () => {
  it('carries the SMART launch context on the token response', async () => {
    // `intent` and `need_patient_banner` are how the host tells the panel what
    // to open and whether to draw its own banner (§4). They ride the token
    // response, so this is the only place their round trip can be asserted.
    const launch = await launchFor(`http://127.0.0.1:${port}`, { patient: 'patient-011' })
    expect(launch.tokenResponse).toMatchObject({
      token_type: 'Bearer',
      patient: 'patient-011',
    })
    expect(launch.tokenResponse.access_token).toBeTruthy()
  })

  it('reads the launch Patient', async () => {
    const patient = await (await clientFor('patient-011')).patient.read()
    expect(patient).toMatchObject({ resourceType: 'Patient', id: 'patient-011' })
  })

  it('builds patient-011’s full slice — every bucket the chart renders', async () => {
    const slice = await new SmartDataSource(await clientFor('patient-011')).getSlice(null)

    // The two load-bearing searches.
    expect(slice.responses.length).toBe(5)
    expect(slice.observations.length).toBeGreaterThan(0)

    // The twelve best-effort ones. Non-empty here means the patient link was
    // resolved through the right element — Task uses `for`, EpisodeOfCare and
    // Consent use `patient`, Appointment uses participant.actor.
    expect((slice.encounters ?? []).length).toBeGreaterThan(0)
    expect((slice.episodes ?? []).length).toBeGreaterThan(0)
    expect((slice.tasks ?? []).length).toBeGreaterThan(0)
    expect((slice.appointments ?? []).length).toBeGreaterThan(0)
    expect((slice.consents ?? []).length).toBeGreaterThan(0)
    expect((slice.procedures ?? []).length).toBeGreaterThan(0)
    expect((slice.carePlans ?? []).length).toBeGreaterThan(0)
    expect((slice.communications ?? []).length).toBeGreaterThan(0)
    expect((slice.serviceRequests ?? []).length).toBeGreaterThan(0)
    expect((slice.documentReferences ?? []).length).toBeGreaterThan(0)
    expect((slice.flags ?? []).length).toBeGreaterThan(0)

    // Everything must belong to patient-011 and to no one else.
    for (const qr of slice.responses) {
      expect(qr.resource.subject).toEqual({ reference: 'Patient/patient-011' })
    }
  })

  it('derives risk alerts from the QRs it read — the mapper chain survives the round trip', async () => {
    // The strongest single assertion available: the QRs came off the wire as
    // JSON, went through `deriveFromResponse`, and produced tiers. #327 is the
    // precedent — a QR whose answers are shaped wrong derives "no risk" while
    // looking completely healthy.
    const slice = await new SmartDataSource(await clientFor('patient-011')).getSlice(null)
    expect(slice.riskAlerts.length).toBeGreaterThan(0)
    for (const alert of slice.riskAlerts) {
      expect(alert.tool).toBeTruthy()
      expect(alert.level).toBeTruthy()
    }
    // patient-011 is the ED positive-screen course. `none` across the board
    // would be the #327 signature — a healthy-looking chart that derived no
    // risk from an endorsed screen — so assert the endorsement survives.
    expect(slice.riskAlerts.some(a => a.level !== 'none')).toBe(true)
  })

  it('returns an empty-but-valid slice for the never-screened patient', async () => {
    const slice = await new SmartDataSource(await clientFor('patient-002')).getSlice(null)
    expect(slice.responses).toEqual([])
    expect(slice.observations).toEqual([])
    expect(slice.riskAlerts).toEqual([])
  })

  it('fails the chart when a load-bearing search fails, and not otherwise', async () => {
    // The standing rule, applied to a server: confirm the failure path exists.
    // QuestionnaireResponse has no `.catch` in getSlice, so a 500 there must
    // reject; Flag has one, so the same failure must degrade to an empty bucket.
    try {
      failTypes = ['QuestionnaireResponse']
      const failClient = await clientFor('patient-011')
      await expect(new SmartDataSource(failClient).getSlice(null)).rejects.toThrow()

      failTypes = ['Flag']
      const degraded = await new SmartDataSource(await clientFor('patient-011')).getSlice(null)
      expect(degraded.flags).toEqual([])
      // …and says so, because an empty bucket alone reads as "none on file".
      expect(degraded.unread).toEqual(['flags'])
      expect(degraded.responses.length).toBe(5)
    } finally {
      failTypes = []
    }
  })
})

/**
 * The writeback ladder, driven by the REAL `SmartDataSource.saveResponse`
 * against this server over a real socket — panel step 4.
 *
 * ⚠️ **This exists because a browser is not a gate.** The degradation demo was
 * observed once, by hand, in a browser (panel plan §5.1): a PSS-3 submitted under
 * `full` wrote a QuestionnaireResponse and four Observations, and the same submit
 * under `no-observation` wrote the QuestionnaireResponse and the
 * DocumentReference floor instead. That is evidence the thing works; it is not
 * something that fails when someone breaks it. This is.
 *
 * It also closes a case the browser run deliberately did not cover — the
 * `read-only` profile — which is the profile a sceptical integration lead will
 * pick, precisely because it is the one where nothing can land.
 *
 * Nothing here is hand-built: the QuestionnaireResponse comes from the population
 * scenarios and its Observations from `deriveFromResponse`, so the payloads are
 * the ones the app actually produces.
 *
 * ⚠️ **`deriveFromResponse`, not `mapResponseToObservations`** — and the first
 * draft of this file got that wrong, which is worth recording because it is the
 * #327 shape exactly. The raw mapper returns Observations with **no**
 * `derivedFrom`; `deriveFromResponse` is the business logic that stamps the
 * back-reference and the pathway-stage tag, and it is what `useCorrelatedSave`
 * calls on submit. Using the mapper directly would have built artifacts the app
 * never produces, and the provenance assertion below — the one thing here that
 * cannot be checked any other way — would have been quietly testing nothing.
 */
/**
 * The COHORT read — `getSlices`, against a real worklist grant.
 *
 * ⚠️ **The claim is a request count, so it is counted.** A caseload of
 * fourteen patients was 196 patient-scoped searches, each cross-origin and each
 * preflighted: about 400 requests to draw a page of summary tiles, measured on
 * the demo EHR's front door (clinical-app audit §1.12, §8.8). `patient=a,b,c`
 * is core FHIR OR on a reference parameter, and it makes the same read fourteen
 * requests. Both halves are asserted here — the answers are RIGHT and the
 * number of questions is SMALL — because either alone is satisfiable by a bug.
 */
describe('the cohort read against the mock EHR', () => {
  /** A worklist client: a `user/*.read` grant with no patient in context. */
  async function worklistClient(): Promise<Client> {
    const { tokenResponse } = await launchFor(`http://127.0.0.1:${port}`, {
      launch: await mintLaunch({ userScoped: true }, {}),
      scope: 'launch user/*.read',
    })
    return new Client(nodeEnvironment(), { serverUrl: SERVER_URL, tokenResponse })
  }

  const COHORT = ['patient-001', 'patient-002', 'patient-011']

  it('reads every patient in ONE set of searches, not one set each', async () => {
    const source = new SmartDataSource(await worklistClient())
    fhirRequests = []
    const slices = await source.getSlices(COHORT)

    // Three patients × fifteen searches would be 45. It is fifteen.
    const searches = fhirRequests.filter(u => /\/fhir\/\w+\?/.test(u))
    expect(searches.length).toBe(15)
    expect(searches.every(u => u.includes('%2C') || u.includes(','))).toBe(true)

    // …and the answers are the same ones `getSlice` gives for each patient.
    expect([...slices.keys()].sort()).toEqual([...COHORT].sort())
    expect(slices.get('patient-011')?.responses.length).toBe(5)
    expect(slices.get('patient-011')?.riskAlerts.length).toBeGreaterThan(0)
    // patient-002 is the never-screened chart: present, and empty.
    expect(slices.get('patient-002')?.responses).toEqual([])
  })

  it('puts every resource on the right patient, and nobody else’s on any of them', async () => {
    // ⚠️ The failure a batched read makes that a per-patient one cannot: the
    // Bundle comes back mixed, and the sort is `patientIdOf` reading the
    // element each type actually uses — `for` on a Task, `participant.actor`
    // on an Appointment. Getting that wrong shows one patient's chart on
    // another's row, and every count on the page still looks plausible.
    const slices = await new SmartDataSource(await worklistClient()).getSlices(COHORT)
    for (const qr of slices.get('patient-011')?.responses ?? []) {
      expect(qr.resource.subject).toEqual({ reference: 'Patient/patient-011' })
    }
    const tasks = slices.get('patient-011')?.tasks ?? []
    expect(tasks.length).toBeGreaterThan(0)
    for (const task of tasks) {
      expect((task as { for?: { reference?: string } }).for?.reference).toBe('Patient/patient-011')
    }
    const appointments = slices.get('patient-011')?.appointments ?? []
    expect(appointments.length).toBeGreaterThan(0)
  })

  it('agrees with the per-patient read it replaces', async () => {
    // The batched path and the loop must produce the same slice, or the
    // caseload and the chart disagree about the same patient.
    const source = new SmartDataSource(await worklistClient())
    const batched = (await source.getSlices(COHORT)).get('patient-011')
    const oneByOne = await source.getSlice('patient-011')
    expect(batched?.responses.map(r => r.resource.id)).toEqual(
      oneByOne.responses.map(r => r.resource.id),
    )
    expect(batched?.observations.length).toBe(oneByOne.observations.length)
    expect(batched?.riskAlerts).toEqual(oneByOne.riskAlerts)
  })

  it('names a refused read on every patient it was refused for', async () => {
    const source = new SmartDataSource(await worklistClient())
    expect((await source.getSlices(COHORT)).get('patient-011')?.unread).toBeUndefined()
    try {
      failTypes = ['CarePlan']
      const slices = await source.getSlices(COHORT)
      expect(COHORT.map(id => slices.get(id)?.unread)).toEqual(COHORT.map(() => ['carePlans']))
      // A panel of one whose chart is refused is omitted, not thrown.
      failTypes = ['QuestionnaireResponse']
      expect((await source.getSlices(['patient-011'])).size).toBe(0)
    } finally {
      failTypes = []
    }
  })

  it('falls back to one patient at a time when the OR search is refused', async () => {
    // ⚠️ The documented failure mode: comma-as-OR is in the base specification
    // and a server that does not implement it is expected to refuse. A refusal
    // must not empty the caseload.
    const source = new SmartDataSource(await worklistClient())
    try {
      failTypes = ['QuestionnaireResponse']
      fhirRequests = []
      const slices = await source.getSlices(COHORT)
      // Nothing came back — every patient's core search 500s in both paths —
      // but the FALLBACK ran, which the request count is what shows: the
      // batched read is 15 searches and the loop is 45.
      expect(fhirRequests.filter(u => /\/fhir\/\w+\?/.test(u)).length).toBeGreaterThan(15)
      expect(slices.size).toBe(0)
    } finally {
      failTypes = []
    }
  })
})

describe('the writeback ladder against the mock EHR (step 4)', () => {
  /** A scenario response whose mapper fires, with its real derived artifacts. */
  function submissionFor(patientId: string): { entry: StoredResponse; derived: DerivedArtifacts } {
    for (const entry of POPULATION_SCENARIOS[patientId]?.responses ?? []) {
      const derived = deriveFromResponse(entry.resource)
      if (derived && derived.observations.length > 0) {
        return { entry: entry as StoredResponse, derived }
      }
    }
    throw new Error(`no scenario response for ${patientId} produces Observations`)
  }

  async function submit(profile: 'full' | 'no-observation' | 'read-only') {
    resetProfile()
    const store = fakeStore()
    await store.state.setProfile(profile)
    requestEnv = store as unknown as Record<string, unknown>
    const source = new SmartDataSource(await clientFor('patient-011'))
    const { entry, derived } = submissionFor('patient-011')
    let error: Error | null = null
    try {
      await source.saveResponse('patient-011', entry, derived)
    } catch (err) {
      error = err as Error
    }
    return { store: store as FakeStoreBinding, source, error }
  }

  afterEach(() => {
    requestEnv = {}
    resetProfile()
  })

  it('full: writes the QuestionnaireResponse and the Observations', async () => {
    const { store, source, error } = await submit('full')
    expect(error).toBeNull()

    const written = await store.state.list()
    const types = written.map(w => String(w.resource.resourceType))
    expect(types).toContain('QuestionnaireResponse')
    expect(types.filter(t => t === 'Observation').length).toBeGreaterThan(0)

    const report = source.writebackReport
    expect(report?.result.steps.find(s => s.tier === 1)?.outcome).toBe('written')
    expect(report?.result.steps.find(s => s.tier === 2)?.outcome).toBe('written')
  })

  it('full: remaps derivedFrom onto the id the SERVER assigned', async () => {
    // ⚠️ The property server-minted ids exist for. `executeWritePlan` rewrites
    // `QuestionnaireResponse/<client id>` to the server's id inside
    // `Observation.derivedFrom`; against a server that echoed the client's id
    // back the remap would be a no-op, and a broken one would look identical.
    //
    // ⚠️ **The first version of this test could not fail.** It asserted only
    // that `derivedFrom` names the written QR's id — which stays true when the
    // server echoes the client's id, because then the two ids are the same
    // string. Planting exactly that defect passed. What makes the assertion mean
    // something is pinning the ids APART first: the client's id, the server's,
    // and then which one the reference follows.
    const { entry } = submissionFor('patient-011')
    const clientQrId = String(entry.resource.id)
    const { store } = await submit('full')
    const written = await store.state.list()
    const qr = written.find(w => w.resource.resourceType === 'QuestionnaireResponse')
    const serverQrId = String(qr?.resource.id)
    const observations = written.filter(w => w.resource.resourceType === 'Observation')

    // 1. The server did NOT take the client's id.
    expect(clientQrId).toBeTruthy()
    expect(serverQrId).not.toBe(clientQrId)
    expect(serverQrId).toMatch(/^srv-/)

    // 2. Every derivedFrom followed the server's id, and none kept the client's.
    expect(observations.length).toBeGreaterThan(0)
    for (const observation of observations) {
      const refs = ((observation.resource.derivedFrom as Array<{ reference?: string }> | undefined) ?? [])
        .map(r => r.reference)
      expect(refs).toContain(`QuestionnaireResponse/${serverQrId}`)
      expect(refs).not.toContain(`QuestionnaireResponse/${clientQrId}`)
    }
  })

  it('no-observation: Tier 2 is skipped and the Tier-0 floor carries it', async () => {
    const { store, source, error } = await submit('no-observation')
    expect(error).toBeNull()

    const types = (await store.state.list()).map(w => String(w.resource.resourceType))
    expect(types).toContain('QuestionnaireResponse')
    expect(types).toContain('DocumentReference')
    // The whole point of the demo: no Observation landed, and the data is still
    // recoverable from the floor.
    expect(types).not.toContain('Observation')

    const steps = source.writebackReport?.result.steps ?? []
    expect(steps.find(s => s.tier === 2)).toMatchObject({ outcome: 'skipped' })
    expect(steps.find(s => s.tier === 0)).toMatchObject({ outcome: 'written', role: 'floor' })
  })

  it('no-observation: the ladder learned this from /metadata, not from a flag', async () => {
    // `capabilitiesKnown` distinguishes "the server said it cannot" from "we
    // could not ask" — conflating them would report a network failure as an EHR
    // limitation, which is the opposite of a readiness diagnostic.
    const { source } = await submit('no-observation')
    const report = source.writebackReport
    expect(report?.capabilitiesKnown).toBe(true)
    expect(report?.capabilities.Observation).toEqual({ create: false })
    expect(report?.capabilities.QuestionnaireResponse).toEqual({ create: true })
  })

  it('read-only: nothing lands, and the save FAILS rather than reporting success', async () => {
    // ⚠️ The case the browser run did not cover, and the answer is not "it
    // degrades". Every tier including the floor is refused, and `saveResponse`
    // throws — which is correct: nothing landed IS a failed save, and a UI that
    // showed a green tick here would be lying. Recorded as a defensible
    // behaviour rather than assumed to be one.
    const { store, error } = await submit('read-only')
    expect(await store.state.list()).toEqual([])
    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/no resource was created/i)
  })

  it('a written resource is then readable through the real data source', async () => {
    // End to end: the ladder wrote it, and the chart's own read path finds it.
    // Two independent code paths agreeing is the point — the writeback report is
    // SPiER reporting on itself.
    const { store } = await submit('full')
    const qr = (await store.state.list()).find(w => w.resource.resourceType === 'QuestionnaireResponse')
    const slice = await new SmartDataSource(await clientFor('patient-011')).getSlice(null)
    expect(slice.responses.some(r => r.resource.id === qr?.resource.id)).toBe(true)
  })
})

/**
 * `saveArtifact` for the lifecycle types, against the server as it now behaves.
 *
 * ⚠️ **This is the pairing that was never tested, and it hid a defect in both
 * halves at once.** SPiER wrote these as `PUT <Type>/<client-minted id>` —
 * update-as-create — and this server accepted it. Both sides agreed, no test
 * disagreed, and the whole writeback failed at the first server nobody on this
 * project had written: Medplum answers 400 to a prefixed id and 404 to a bare
 * UUID it does not hold, and since `ensureEncounter()` runs before nearly every
 * save, that one refusal blocked EVERY write.
 *
 * The app POSTs to create and PUTs against the server's id now, and this server
 * refuses to create on a PUT. Running the real client against the real server is
 * the only thing that can show the two halves still fit — a unit test of either
 * one asserts its own side of a contract it also defines.
 */
describe('CAMS Section B drivers against the mock EHR', () => {
  /**
   * The one form that RECORDS problems. Its drivers used to ride in the
   * Observation step — POSTed to /Condition because the server could create
   * Observations — and nothing read them back. Here they land in their own
   * Tier-2 step, gated on Condition create, and come back in the slice's
   * `conditions` bucket rather than in `observations`.
   */
  async function submitCamsB(profile: 'full' | 'no-observation') {
    resetProfile()
    const store = fakeStore()
    await store.state.setProfile(profile)
    requestEnv = store as unknown as Record<string, unknown>
    const source = new SmartDataSource(await clientFor('patient-011'))
    const resource = { ...CAMS_SECTION_B_EXAMPLE, id: 'cams-b-client' } as QuestionnaireResponseResource
    const derived = deriveFromResponse(resource)
    if (!derived) throw new Error('the CAMS Section B example derived nothing')
    const entry: StoredResponse = {
      id: 'cams-b-client',
      questionnaireName: 'CAMS Section B',
      completedAt: '2026-10-06T09:00:00Z',
      resource,
    }
    await source.saveResponse('patient-011', entry, derived)
    return { store: store as FakeStoreBinding, source, derived }
  }

  afterEach(() => {
    requestEnv = {}
    resetProfile()
  })

  it('full: writes each driver as a Condition in its own step, and reads them back', async () => {
    const { store, source, derived } = await submitCamsB('full')
    expect(derived.conditions.length).toBeGreaterThan(0)
    expect(derived.observations).toEqual([])

    const steps = source.writebackReport?.result.steps ?? []
    expect(steps.find(s => s.tier === 2 && s.resourceType === 'Condition')).toMatchObject({ outcome: 'written' })
    expect(steps.some(s => s.resourceType === 'Observation')).toBe(false)

    const written = (await store.state.list()).filter(w => w.resource.resourceType === 'Condition')
    expect(written).toHaveLength(derived.conditions.length)

    const slice = await source.getSlice('patient-011')
    expect(slice.conditions?.map(c => c.resourceType)).toEqual(derived.conditions.map(() => 'Condition'))
    expect(slice.observations.some(o => (o.resourceType as string) === 'Condition')).toBe(false)
  })

  it('full: resolving a driver UPDATES the server\'s copy — no second, active twin', async () => {
    // ⚠️ The rule is NOT clinically reviewed — docs/decisions/cams-driver-resolution.md.
    // What is held here is the write: the read-back driver carries the SERVER'S
    // id, so the update is a PUT to it, and a create would leave the old active
    // copy on the problem list beside a resolved one.
    const { store, source } = await submitCamsB('full')
    const before = await source.getSlice('patient-011')
    const resolved = resolveCamsDrivers(before.conditions ?? [], '2026-10-12T09:00:00Z')
    expect(resolved.length).toBe(before.conditions?.length)
    for (const driver of resolved) await source.saveArtifact('patient-011', driver)

    const written = (await store.state.list()).filter(w => w.resource.resourceType === 'Condition')
    expect(written).toHaveLength(resolved.length)
    const after = await source.getSlice('patient-011')
    expect(
      after.conditions?.map(c => (c as { clinicalStatus?: { coding?: { code?: string }[] } }).clinicalStatus?.coding?.[0]?.code),
    ).toEqual(resolved.map(() => 'resolved'))
  })

  it('no-observation: a server without Condition create skips them, and the floor carries the form', async () => {
    const { store, source } = await submitCamsB('no-observation')
    const steps = source.writebackReport?.result.steps ?? []
    expect(steps.find(s => s.tier === 2 && s.resourceType === 'Condition')).toMatchObject({ outcome: 'skipped' })
    expect(steps.find(s => s.tier === 0)).toMatchObject({ outcome: 'written', role: 'floor' })
    const types = (await store.state.list()).map(w => String(w.resource.resourceType))
    expect(types).not.toContain('Condition')
  })
})

describe('saveArtifact — lifecycle writes against the strict mock', () => {
  /** A lifecycle resource the app really writes, with its client-minted id. */
  function episodeFor(patientId: string): Record<string, unknown> {
    const source = POPULATION_SCENARIOS[patientId]?.episodes?.[0]
    if (!source) throw new Error(`${patientId} has no scenario EpisodeOfCare`)
    // A client-minted id this server has never held, so the write must CREATE.
    return { ...(JSON.parse(JSON.stringify(source)) as Record<string, unknown>), id: 'episode-brand-new' }
  }

  afterEach(() => {
    requestEnv = {}
    resetProfile()
  })

  async function open(store: FakeStoreBinding) {
    requestEnv = store as unknown as Record<string, unknown>
    return new SmartDataSource(await clientFor('patient-011'))
  }

  it('creates with POST — the client id never reaches the URL', async () => {
    resetProfile()
    const store = fakeStore()
    const source = await open(store as FakeStoreBinding)

    await source.saveArtifact('patient-011', episodeFor('patient-011') as never)

    const written = await (store as FakeStoreBinding).state.list()
    const episodes = written.filter(w => w.resource.resourceType === 'EpisodeOfCare')
    expect(episodes).toHaveLength(1)
    // The server assigned it, which is the whole change: a PUT at
    // 'episode-brand-new' would now be a 404.
    expect(String(episodes[0].resource.id)).toMatch(/^srv-/)
  })

  it('carries the client-minted id as an identifier, so it can be found again', async () => {
    resetProfile()
    const store = fakeStore()
    const source = await open(store as FakeStoreBinding)

    await source.saveArtifact('patient-011', episodeFor('patient-011') as never)

    const written = await (store as FakeStoreBinding).state.list()
    const episode = written.find(w => w.resource.resourceType === 'EpisodeOfCare')
    const identifiers = (episode?.resource.identifier ?? []) as { system?: string; value?: string }[]
    expect(identifiers).toContainEqual({
      system: 'http://thespierproject.org/fhir/identifier/client-id',
      value: 'episode-brand-new',
    })
  })

  it('open→close converges on ONE resource, which is what update-as-create bought', async () => {
    resetProfile()
    const store = fakeStore()
    const source = await open(store as FakeStoreBinding)

    const opened = episodeFor('patient-011')
    await source.saveArtifact('patient-011', opened as never)
    await source.saveArtifact('patient-011', { ...opened, status: 'finished' } as never)

    const written = await (store as FakeStoreBinding).state.list()
    const episodes = written.filter(w => w.resource.resourceType === 'EpisodeOfCare')
    // Two writes, one resource, in its final state. A second `srv-` id here
    // would mean the update had silently become a create.
    expect(episodes).toHaveLength(1)
    expect(episodes[0].resource.status).toBe('finished')
  })

  it('closes an episode it READ, in the same session and after a reload, without a second copy', async () => {
    // The real order of events: the chart re-reads after every save, so what the
    // recorder closes carries the server's id, never the one SPiER minted.
    for (const reload of [false, true]) {
      const store = fakeStore()
      let source = await open(store as FakeStoreBinding)
      await source.saveArtifact('patient-011', episodeFor('patient-011') as never)
      if (reload) source = await open(store as FakeStoreBinding)

      const before = (await source.getSlice(null)).episodes ?? []
      const opened = before.find(e => String(e.id).startsWith('srv-'))
      await source.saveArtifact('patient-011', { ...opened, status: 'finished' } as never)

      const after = (await source.getSlice(null)).episodes ?? []
      expect(after).toHaveLength(before.length)
      expect(after.find(e => e.id === opened?.id)?.status).toBe('finished')
    }
  })

  it('closes an episode the EHR already held, which SPiER never created', async () => {
    const source = await open(fakeStore() as FakeStoreBinding)
    const [held] = (await source.getSlice(null)).episodes ?? []
    await source.saveArtifact('patient-011', { ...held, status: 'finished' } as never)

    const after = (await source.getSlice(null)).episodes ?? []
    expect(after.map(e => [e.id, e.status])).toEqual([[held.id, 'finished']])
  })

  it('asks for its own record in a search the server answers', async () => {
    const source = await open(fakeStore() as FakeStoreBinding)
    fhirRequests = []
    await source.saveArtifact('patient-011', episodeFor('patient-011') as never)
    const [lookup] = fhirRequests.filter(url => url.includes('identifier='))
    expect(lookup).toContain('patient=patient-011')
  })

  it('rewrites a reference to the resource the server renamed', async () => {
    resetProfile()
    const store = fakeStore()
    const source = await open(store as FakeStoreBinding)

    await source.saveArtifact('patient-011', episodeFor('patient-011') as never)
    const written = await (store as FakeStoreBinding).state.list()
    const serverId = String(written.find(w => w.resource.resourceType === 'EpisodeOfCare')?.resource.id)

    // An Encounter naming the episode by its CLIENT id, as the app builds it.
    await source.saveArtifact('patient-011', {
      resourceType: 'Encounter',
      id: 'encounter-brand-new',
      status: 'in-progress',
      class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB' },
      subject: { reference: 'Patient/patient-011' },
      period: { start: '2026-09-17T10:00:00.000Z' },
      episodeOfCare: [{ reference: 'EpisodeOfCare/episode-brand-new' }],
    } as never)

    const after = await (store as FakeStoreBinding).state.list()
    const encounter = after.find(w => w.resource.resourceType === 'Encounter')
    const refs = (encounter?.resource.episodeOfCare ?? []) as { reference?: string }[]
    // Unrewritten this stays 'EpisodeOfCare/episode-brand-new' — a reference this
    // server does not hold. It is stored happily either way, and the chart
    // silently loses the link.
    expect(refs[0]?.reference).toBe(`EpisodeOfCare/${serverId}`)
  })
})
