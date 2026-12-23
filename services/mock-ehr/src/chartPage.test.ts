/**
 * The host chrome — panel step 5.
 *
 * These are HTML-shape assertions, which are weak tests of a page and the right
 * tests for *these* properties: each one below is a thing that would break the
 * embedded launch silently, and none of them is visible in a screenshot.
 *
 * The claim step 5 exists to settle — that the panel renders inside a
 * cross-origin iframe — cannot be made here at all. It needs a browser, two
 * origins and a real OAuth round trip; see `docs/plans/archive/embedded-panel-smart-launch.md`
 * §6 for what was actually observed. What this file protects is everything that
 * has to be right *before* a browser can prove anything.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { SCENARIO_ANCHOR } from '@spier/demo-population'
import app from './app'
import { DEMO_PATIENTS, DEMO_PATIENTS_BY_ID, HELD_RESOURCES, resourceByKeyAsOf } from './fixtures'
import { chartRecordFor, problemsOf } from './chartRecord'
import { servableFor } from './fhirResponses'
import { fakeStore } from './__fixtures__/store'
import { deriveFromResponse } from '@spier/core/lib/deriveFromResponse'
import type { QuestionnaireResponseResource } from '@spier/core/types/fhir'
import PHQ9_EXAMPLE from '@spier/fhir-artifacts/generated/QuestionnaireResponse-ExamplePHQ9Response.json'
import CAMS_SECTION_B_EXAMPLE from '@spier/fhir-artifacts/generated/QuestionnaireResponse-ExampleCAMSSectionBResponse.json'
import { esc } from './hostChrome'
import { rankCards } from './client/cdsRanking'
import { LIVE_REGIONS } from './client/types'
import { TRY_IT_ORDER, storyOf } from './demoStories'
import { SERVICE_ID } from '../../cds/src/service'

const BASE = 'https://mock-ehr.test'

async function html(path: string) {
  const res = await app.request(`${BASE}${path}`)
  return { res, body: await res.text() }
}

/**
 * The page's client module, as the Worker serves it. Since 2026-09-20 a page
 * ships no inline script: its behaviour is `src/client/<name>.ts`, built into
 * `src/client/dist/` (which `pretest` does) and referenced by one
 * `<script type="module" src>`. Assertions about what the page DOES go here;
 * assertions about what it SHOWS stay on the HTML.
 */
async function clientModule(path: string) {
  const { body } = await html(path)
  const m = body.match(/<script type="module" src="([^"]+)"><\/script>/)
  if (!m) throw new Error(`no client module on ${path}`)
  const res = await app.request(`${BASE}${m[1].replace(/&amp;/g, '&')}`)
  expect(res.status).toBe(200)
  return res.text()
}

describe('the front door', () => {
  it('lists every demo patient, with a way into each chart', async () => {
    // ⚠️ On `/`, not `/chart`. The list IS the front door now — the operator's
    // bench moved to /settings after the old root proved undiscoverable.
    const { res, body } = await html('/')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(DEMO_PATIENTS.length).toBe(14)
    for (const patient of DEMO_PATIENTS) {
      expect(body).toContain(`href="/chart/${patient.id}"`)
      expect(body).toContain(patient.name)
    }
  })

  it('says what to do in its first paragraph, and that this host is not SPiER', async () => {
    // The reported defect was not knowing what to do here. The front door has to
    // answer that in its first paragraph — and the instruction comes BEFORE the
    // disclaimer, not after it. The first version led with "This is not SPiER"
    // and put the instruction under the caseload frame and a warning box.
    const { body } = await html('/')
    expect(body).toContain('This host is not SPiER')
    expect(body).toContain('Open a chart')
    expect(body.indexOf('Open a chart')).toBeLessThan(body.indexOf('This host is not SPiER'))
  })

  it('leads with "Start here": three named charts, each with a reason and a thing to notice', async () => {
    // Fourteen names with demographics gave a viewer no reason to open one chart
    // over another, and the natural first click was a finished episode with
    // nothing left to do. The picks are where the demo has something to do.
    const { body } = await html('/')
    expect(body).toContain('<h2>Start here</h2>')
    for (const id of TRY_IT_ORDER) {
      const patient = DEMO_PATIENTS_BY_ID.get(id)!
      const { tryIt } = storyOf(id)
      expect(body).toContain(`<h3 class="try__name">${patient.name}</h3>`)
      expect(body).toContain(tryIt!.why)
      expect(body).toContain(`class="btn btn--primary" href="/chart/${id}"`)
    }
    // Before the full list and before the drawer. ⚠️ It is no longer before the
    // caseload launch — see the ordering test below for why that flipped, and
    // why the property that mattered was never "picks first".
    expect(body.indexOf('Start here')).toBeLessThan(body.indexOf('<table'))
    expect(body.indexOf('Start here')).toBeLessThan(body.indexOf('<details class="hood"'))
  })

  it('gives every row a one-line story and drops the FHIR id column', async () => {
    const { body } = await html('/')
    for (const patient of DEMO_PATIENTS) {
      expect(body).toContain(`<td class="story">${storyOf(patient.id).story}`)
    }
    expect(body).not.toContain('<th>FHIR id</th>')
  })

  it('frames the caseload as a real LAUNCH, never as a hardcoded URL', async () => {
    // ⚠️ **This test has now been written three ways, and what it pins is the
    // FRAME'S PROVENANCE rather than the frame's presence.**
    //
    //   1. Until #401 the caseload sat in an `<iframe>` at
    //      `?embed=1#/population/summary` carrying no `iss` and no `launch`. The
    //      test of the day pinned that URL so the frame could not quietly widen
    //      into the whole lens.
    //   2. #401 replaced it with a launch button and the test inverted: the
    //      assertion became `not.toContain('<iframe')`, because a leftover frame
    //      beside a launch button would have put bundled demo data next to live
    //      data with nothing saying which was which.
    //   3. 2026-09-17: the frame is back, and that objection is answered rather
    //      than ignored — there is only one caseload on the page now and it is
    //      the live one, because the frame IS the launch.
    //
    // So "is there a frame" is not the property. The property is that nothing in
    // the markup names a destination: the page ships `about:blank` and asks the
    // server for a context, exactly as the chart's dock does.
    const { body } = await html('/')
    expect(body).toContain('<iframe id="activity"')
    expect(body).toContain('src="about:blank"')
    // ⚠️ The regression this guards is a launch context minted at CACHE time and
    // handed to whoever loads the page next. No `iss`, no `launch` and no app
    // origin may appear in server-rendered markup.
    expect(body).not.toMatch(/<iframe[^>]*src="https?:/)
    expect(body).not.toContain('#/population/summary')
    // The page asks the SERVER for the launch rather than assembling one: it
    // never builds OAuth parameters, exactly as the chart's launch does not.
    // That request lives in the page's client module (src/client/home.ts), so
    // it is read from the module the Worker serves — the markup holds no code.
    const module = await clientModule('/')
    expect(module).toMatch(/fetch\(["']\/_admin\/launch["']/)
    expect(module).toContain('userScoped: true')
    // ⚠️ `embed: true` is what makes it a panel rather than a whole app in a box,
    // and it is also what makes the app land on the SUMMARY rather than on a
    // second sortable patient list above this page's own patient table.
    expect(module).toContain('embed: true')
    expect(body).not.toMatch(/<script(?![^>]*\btype="(?:module|application\/json)")[^>]*>/)
    // ⚠️ The honesty claim MOVED rather than being dropped. The old page said
    // "not a SMART launch" because it was not one; this one is, so what survives
    // is the narrower sentence about who runs the host.
    expect(body).not.toContain('Embedded, but <strong>not a SMART launch</strong>')
    expect(body).toContain('does not prove is interoperability')
  })

  it('keeps the instruction above the caseload launch, and the caveats in a closed drawer', async () => {
    // \u26a0\ufe0f **This assertion has now been written three ways, and only the parts
    // kept below survived all three.** It once pinned the caseload FIRST, then
    // pinned it BELOW the patient table, and now the caseload is first again.
    // The position is not the property \u2014 `chartPage.ts`'s ordering comment has
    // the full history \u2014 so what is asserted here is what each pass was actually
    // defending:
    //
    //   1. the instruction ("Open a chart") outranks every section, including
    //      this one, so a viewer is never met by an activity before being told
    //      what the page is for; and
    //   2. the caveats are in a CLOSED drawer rather than inline beside the
    //      launch, which is the half that made moving it up safe at all.
    //
    // A bare `toBeLessThan` on the launch and the table would be pinning taste.
    const { body } = await html('/')
    const launch = body.indexOf('data-launch-worklist')
    expect(body.indexOf('Open a chart')).toBeLessThan(launch)
    // ⚠️ And above the FRAME too, which is the half that matters since
    // 2026-09-17. The rule the three earlier passes were defending is
    // *instruction before density*, and a framed activity is the densest thing
    // on the page — so the instruction outranking the launch button is not
    // enough on its own any more.
    expect(body.indexOf('Open a chart')).toBeLessThan(body.indexOf('<iframe id="activity"'))
    const hood = body.indexOf('<details class="hood"')
    expect(hood).toBeGreaterThan(launch)
    // The launch is a launch, not an inlined warning box: nothing from the
    // drawer's caveat prose may appear above it.
    expect(body.indexOf('does not prove is interoperability')).toBeGreaterThan(launch)
    // Closed by default: `<details open>` would put the caveats back on screen.
    expect(body).not.toMatch(/<details class="hood"[^>]*\sopen/)
    // \u2026and the disclaimer lives inside it rather than being dropped.
    expect(body.indexOf('Demonstration host only')).toBeGreaterThan(hood)
    expect(body).toContain('does not prove is interoperability')
  })

  it('keeps the operator bench reachable, off the front door', async () => {
    expect((await html('/')).body).toContain('href="/settings"')
    const settings = await html('/settings')
    expect(settings.res.status).toBe(200)
    expect(settings.body).toContain('data-profile="full"')
  })

  it('redirects the old /chart list URL rather than 404ing it', async () => {
    // It is in the README, in two plan docs, and in anyone's history.
    const res = await app.request(`${BASE}/chart`)
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('/')
  })
})

describe('one patient chart', () => {
  it('draws the host banner from the Patient resource', async () => {
    const maria = DEMO_PATIENTS_BY_ID.get('patient-011')!
    const { res, body } = await html('/chart/patient-011')
    expect(res.status).toBe(200)
    expect(body).toContain(maria.name)
    // ⚠️ The MRN, specifically. The deployed panel showed "MRN patient-011" for
    // this patient (#369) because the reader fell back to the resource id, and
    // the host banner is now the thing the panel is being compared against — so
    // a host that made the same mistake would make the panel's fix invisible.
    expect(maria.mrn).toBe('11011')
    expect(body).toContain('MRN 11011')
    expect(body).not.toContain('MRN patient-011')
  })

  it('frames the panel rather than linking to it', async () => {
    // The whole point of the step. A page that opened a new tab would prove
    // nothing about `frame-ancestors`.
    const { body } = await html('/chart/patient-011')
    expect(body).toContain('<iframe')
    expect(body).toContain('id="panel"')
  })

  it('frames the CLINICAL Worker by default, not the adoption guide', async () => {
    // The host frames the build a real EHR would get: the two SMART apps, no
    // guide routes, no synthetic patient. Pointing it at the guide build still
    // worked — that build contains the same two apps — which is exactly why
    // this needs an assertion rather than a default nobody re-reads.
    const { body } = await html('/chart/patient-011')
    expect(body).toContain('https://spier-clinical.spier-project.workers.dev')
    expect(body).not.toContain('guide.thespierproject.org/#')
  })

  it('points the CDS call at the CDS Worker by default — a THIRD origin', async () => {
    // ⚠️ This used to read "the panel's own origin", derived from the panel base
    // because one Worker served the SPA and /cds-services together. That stopped
    // being true when services/clinical shipped, and the derivation would then
    // have pointed this fetch at a Worker with no such route — answering 200
    // with the SPA's HTML rather than anything a reader would call an error.
    //
    // ⚠️ Three origins now, none derivable from another: the panel is the
    // clinical Worker, the service is `spier-cds`, and the guide is a third.
    const { body } = await html('/chart/patient-011')
    expect(body).toContain('https://spier-cds.spier-project.workers.dev/cds-services/spier-patient-view')
    // The two really are different hosts now; a regression to the derivation
    // would put the service on the panel's origin.
    expect(body).not.toContain('https://spier-clinical.spier-project.workers.dev/cds-services')
  })

  it('points the CDS call elsewhere when MOCK_CDS_BASE_URL says so, and still frames the panel from its own base', async () => {
    // Each var moves its own host independently — neither default is derived
    // from the other any more. Only the ORIGIN is taken from the var — a
    // path on it is ignored, because the service path is this Worker's to know.
    const res = await app.request(`${BASE}/chart/patient-011`, {}, {
      MOCK_PANEL_BASE_URL: 'https://app.example.org/',
      MOCK_CDS_BASE_URL: 'https://cds.example.org/some/path',
    })
    const body = await res.text()
    expect(body).toContain('"https://cds.example.org/cds-services/spier-patient-view"')
    expect(body).toContain('"https://app.example.org"')
    expect(body).not.toContain('app.example.org/cds-services')
  })

  it('404s a patient this server does not hold', async () => {
    const { res } = await html('/chart/patient-999')
    expect(res.status).toBe(404)
  })

  it('names the CDS service path the panel host actually serves', async () => {
    // The path is hand-written in app.ts to keep the card builder out of this
    // Worker's bundle (see the comment on CDS_SERVICE_PATH). This is the gate
    // that makes that safe: a renamed service fails here rather than in a
    // browser.
    const { body } = await html('/chart/patient-011')
    expect(body).toContain(`/cds-services/${SERVICE_ID}`)
  })
})

describe('POST /_admin/launch — the embed flag', () => {
  async function mint(payload: Record<string, unknown>) {
    const res = await app.request(`${BASE}/_admin/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    return { res, body: (await res.json()) as { launchUrl?: string; error?: string } }
  }

  it('puts embed=1 in the QUERY, before the fragment', async () => {
    // ⚠️ The trap this pins. The app reads the embed flag from
    // `location.search` on purpose (PresentationProvider) — under HashRouter
    // that is what makes it survive in-app navigation. Appended after the `#`
    // it becomes part of the route and is silently ignored, and the panel would
    // render full EHR chrome inside the host's iframe with nothing failing.
    const { body } = await mint({ patient: 'patient-011', embed: true })
    const url = new URL(body.launchUrl!)
    expect(url.searchParams.get('embed')).toBe('1')
    expect(url.hash).toBe('#/launch')
    // Belt and braces: the literal ordering, since a URL object would happily
    // parse a query that came after the hash as part of the hash.
    expect(body.launchUrl!.indexOf('embed=1')).toBeLessThan(body.launchUrl!.indexOf('#'))
  })

  it('omits embed entirely when not asked, so a top-level launch is unaffected', async () => {
    const { body } = await mint({ patient: 'patient-011' })
    expect(new URL(body.launchUrl!).searchParams.has('embed')).toBe(false)
  })

  it('puts embed=0 in the QUERY when a caller says NOT embedded', async () => {
    // ⚠️ The defect this pins (audit §1.13). The app persists the embed flag in
    // sessionStorage for the TAB, because the OAuth leg replaces the query
    // string and the flag has to survive it. So "send nothing" does not mean
    // "not embedded" — it means "no opinion", and a tab that was ever embedded
    // keeps panel chrome on the next top-level launch. `embed=0` is the only
    // way for a caller to say otherwise without opening a new tab, and
    // PresentationProvider records an explicit parameter either way.
    const { body } = await mint({ patient: 'patient-011', embed: false })
    const url = new URL(body.launchUrl!)
    expect(url.searchParams.get('embed')).toBe('0')
    expect(url.hash).toBe('#/launch')
    // Before the `#`, for the same reason embed=1 is.
    expect(body.launchUrl!.indexOf('embed=0')).toBeLessThan(body.launchUrl!.indexOf('#'))
  })

  it('sends embed: false from BOTH of the front door\'s top-level launches', async () => {
    // The host half of the same defect: the route can emit embed=0 and it is
    // worth nothing until the page asks for it. Both worklist buttons open in
    // THIS tab — the tab whose framed caseload has already launched embedded.
    const module = await clientModule('/')
    expect(module).toContain('embed: false')
    // Both branches of the intent ternary, so adding an intent cannot quietly
    // drop the flag on one of them.
    expect(module.match(/embed:\s*false/g)?.length).toBe(2)
    // And the framed caseload above them is still the embedded one.
    expect(module).toContain('embed: true')
  })

  it('still carries iss and launch, which are what make it a SMART launch', async () => {
    const { body } = await mint({ patient: 'patient-011', embed: true })
    const url = new URL(body.launchUrl!)
    expect(url.searchParams.get('iss')).toBe(`${BASE}/fhir`)
    expect(url.searchParams.get('launch')).toBeTruthy()
  })

  it('rejects an unknown patient rather than minting a launch for nobody', async () => {
    const { res, body } = await mint({ patient: 'patient-999', embed: true })
    expect(res.status).toBe(400)
    expect(body.error).toContain('patient-999')
  })
})

describe('demographics are derived, not restated', () => {
  it('reads the MRN from Patient.identifier for every patient', async () => {
    // If this ever falls back to the resource id for anyone, the host banner
    // starts disagreeing with the panel's — which is exactly the two-sources
    // disagreement #369 found on the deployed chart.
    for (const patient of DEMO_PATIENTS) {
      expect(patient.mrn).not.toBe(patient.id)
      expect(patient.mrn).toMatch(/^\d+$/)
      expect(patient.name).not.toBe('—')
      expect(patient.birthDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })
})

describe('the chart shows what this server holds about the patient', () => {
  // The labels below are the scenario's own dates, so read them on the day the
  // scenarios are authored against. On any other day every one moves by the
  // same number of days — the last test in this block — because this server
  // serves the population as of today (packages/demo-population/src/scenarioDates.ts).
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${SCENARIO_ANCHOR}T15:00:00Z`))
  })
  afterAll(() => { vi.useRealTimers() })

  it('draws the header chips from the patient’s OWN active resources', async () => {
    // patient-011 has an active Flag and an open EpisodeOfCare, and both of its
    // Tasks are completed. So: two chips, and no "tasks open" chip — a header
    // that kept showing finished work is a header nobody reads twice.
    const { body } = await html('/chart/patient-011')
    expect(body).toContain('Active suicide-safer care episode')
    expect(body).toContain('Episode open · since 2 Aug')
    expect(body).not.toContain('task open')
  })

  it('does not say the same thing twice when a flag already named the episode', async () => {
    // ⚠️ patient-011's flag reads "Active suicide-safer care episode" and its
    // EpisodeOfCare is of type "Suicide-safer care episode". Rendered as written
    // they are two pills saying one thing, which is how a header teaches people
    // to stop reading it. patient-009 has the episode and no flag, so there the
    // type IS the chip's information and stays.
    //
    // ⚠️ Matched case-INSENSITIVELY, which is the whole reason this is a test and
    // not an eyeball: the flag spells it "Active suicide-safer care episode" and
    // the episode type spells it "Suicide-safer care episode". A case-sensitive
    // check finds no duplicate at all and passes a header that visibly stutters.
    const { body: flagged } = await html('/chart/patient-011')
    expect(flagged.match(/suicide-safer care episode/gi)).toHaveLength(1)
    const { body: unflagged } = await html('/chart/patient-009')
    expect(unflagged).toContain('Suicide-safer care episode · since 28 Jul')
  })

  it('counts outstanding tasks rather than listing one chip each', async () => {
    // patient-012's single Task is `requested`. One chip, and the task's own
    // words are the hover title — which tasks they are is the chart body's
    // question, not the header's.
    const { body } = await html('/chart/patient-012')
    expect(body).toContain('>1 task open<')
    expect(body).toContain('Re-screen for suicide risk')
  })

  it('puts the assessment results where a chart puts vitals, newest first', async () => {
    // ⚠️ The ORDER is the assertion. The tile row answers "where is this patient
    // now", so a row that led with the first screen of the admission would
    // answer a question nobody asked.
    const { body } = await html('/chart/patient-011')
    const latest = body.indexOf('tile__value">High risk<')
    const determination = body.indexOf('Further evaluation of risk is necessary')
    const firstScreen = body.indexOf('tile__value">Non-Acute Positive Screen<')
    for (const [name, at] of [['risk level', latest], ['determination', determination], ['screen', firstScreen]] as const) {
      expect(at, name).toBeGreaterThan(-1)
    }
    expect(latest).toBeLessThan(determination)
    expect(determination).toBeLessThan(firstScreen)
  })

  it('separates instruments that share a LOINC, and trends only a repeat of the SAME one', async () => {
    // ⚠️ The defect this is written against: keyed on the LOINC alone, all four
    // of patient-011's Observations are 93374-7, so the chart's richest record
    // collapsed into ONE tile — the ASQ screen, the safety assessment's
    // determination and the C-SSRS risk level counted as one measurement taken
    // four times. What each answers from (its value's code system) is what tells
    // them apart: `sameMeasurement` in chartRecord.ts.
    const results = chartRecordFor('patient-011').results
    expect(results).toHaveLength(3)
    // The harmonized concept Observations DO share a profile, so they are one
    // tile — the cross-instrument risk level, which is what the concept layer is
    // for. Since SPiER derives a concept from every result a published map
    // covers, that tile's history starts at her ASQ screen (moderate) and the
    // tile trends against it, not against the unchanged C-SSRS reassessment.
    const risk = results.find(r => r.value === 'High risk')!
    expect(risk.trend).toBe('was Moderate risk on 2 Aug')
    // patient-013's deferred screen and its re-attempt are one measurement, so
    // that one does trend.
    expect(chartRecordFor('patient-013').results[0]!.trend).toContain('Temporarily Unknown')
  })

  it('renders an absent result as a result rather than as nothing', async () => {
    // patient-013's first Observation has no value at all — it has a
    // `dataAbsentReason`, and "the screen was deferred because the patient was
    // not alert enough to answer reliably" is a clinical finding. A chart that
    // dropped it would lose the fact that a screen was attempted and could not
    // be completed. Here it is superseded by the re-attempt six hours later, so
    // it reaches the page as that tile's trend — which is the same rule, seen
    // from the other end.
    const { body } = await html('/chart/patient-013')
    expect(body).toContain('was Temporarily Unknown on 7 Aug')
  })

  it('keeps a free-text observation OUT of the tile row', async () => {
    // patient-014's shift-change sweep is a 200-character valueString. A tile is
    // a label and a short value; the rule is the value's KIND, not its length.
    const { body } = await html('/chart/patient-014')
    expect(body).not.toContain('Environmental safety re-sweep')
  })

  it('gives every scored result a tone, because every one of them is interpreted', () => {
    // ⚠️ **The gap this closes.** 11 of the 24 scored Observations carried no
    // `interpretation` — every ASQ result and every risk-tier status — so an
    // "Acute Positive Screen" rendered in the same neutral blue as a routine
    // note while a PHQ-9 of 18 rendered critical. The tone is read from the
    // Observation's own `interpretation` code and NEVER inferred from the
    // value's wording (see TONE_FOR_INTERPRETATION), so a missing code could
    // only ever show up as missing colour — which is the honest failure and
    // also the invisible one.
    //
    // The fixtures now carry what their own mapper writes: `asq.ts` gives any
    // positive screen `A` and a negative `N`; `safet.ts` gives any tier above
    // no-risk `A`. A toneless scored result means a fixture has drifted from
    // the mapper that would have produced it.
    let scored = 0
    for (const patient of DEMO_PATIENTS) {
      for (const tile of chartRecordFor(patient.id).results) {
        expect(tile.tone, `${patient.id}: ${tile.label} = ${tile.value}`).not.toBe('info')
        scored += 1
      }
    }
    // A floor: every assertion above is inside a loop, and a derivation that
    // returned nothing would satisfy all of them by never running.
    expect(scored).toBeGreaterThan(18)
  })

  it('says so plainly when a chart has no results, rather than drawing an empty grid', async () => {
    // patient-002's one Observation carries no value and no dataAbsentReason —
    // it is an encounter marker, not a result. "Nothing has been recorded" is
    // this chart's actual finding and the reason its story is worth opening.
    const { body } = await html('/chart/patient-002')
    expect(body).toContain('No assessment results are on file')
    expect(body).not.toContain('<ul class="tiles">')
  })

  it('invents nothing: every chip and tile points at a resource this server serves', async () => {
    // ⚠️ **The demo's central claim, as a test.** The panel beside this chart is
    // supposed to be reading a real record, so a chart padded with plausible
    // vitals nobody can fetch is the one thing that would make the rest of it
    // unbelievable. Every chip and every tile therefore names the resource it
    // states a fact about, and every one of those references has to resolve.
    //
    // ⚠️ This began as a comparison of the rendered LABEL against the scenario
    // JSON, and it was the wrong property twice over: it went red for an honest
    // chart the moment a label was composed from a date, and it needed a
    // hand-written exemption for the task chip, which is a count. A count and a
    // composed date are both fine; a resource that does not exist is not.
    const held = new Set(
      HELD_RESOURCES.map(h => `${h.resource.resourceType}/${String(h.resource.id)}`),
    )
    let checked = 0
    for (const patient of DEMO_PATIENTS) {
      const { body } = await html(`/chart/${patient.id}`)
      const record = chartRecordFor(patient.id)
      for (const tile of record.results) {
        expect(held, `${patient.id}: ${tile.from}`).toContain(tile.from)
        // The VALUE is quoted rather than composed, so it is checkable directly —
        // and it is the one a fabricated number would appear in.
        expect(JSON.stringify(resourceByKeyAsOf(tile.from)), tile.from).toContain(tile.value)
        expect(body).toContain(tile.value)
        checked += 1
      }
      for (const chip of record.chips) {
        expect(chip.from.length, `${patient.id}: ${chip.label}`).toBeGreaterThan(0)
        for (const ref of chip.from) expect(held, `${patient.id}: ${ref}`).toContain(ref)
        checked += 1
      }
      for (const section of [...record.main, ...record.side]) {
        for (const entry of section.entries) {
          expect(held, `${patient.id}: ${entry.from}`).toContain(entry.from)
          // ⚠️ Escaped before comparing. One referral is titled "Outpatient
          // referral & receipt confirmed", which reaches the page as `&amp;` —
          // so a raw comparison fails on a page that is correct, and would have
          // been "fixed" by loosening the assertion rather than by escaping it.
          expect(body).toContain(esc(entry.title))
          checked += 1
        }
      }
    }
    // ⚠️ A floor, because every assertion above is inside a loop: a derivation
    // that returned nothing at all would satisfy every one of them by never
    // running. Well under the 31 the fourteen charts render today.
    expect(checked).toBeGreaterThan(20)
  })

  it('reads the same chart on any day, every date moved by the days since the anchor', async () => {
    // 56 days on is the day the drift was reported: patient-011's episode, open
    // since 2 Aug as authored, read "since 2 Aug" two months later — and its
    // reassessment, due 9 Aug, read 58 days overdue.
    vi.setSystemTime(new Date('2026-10-06T15:00:00Z'))
    try {
      const { body } = await html('/chart/patient-011')
      expect(body).toContain('Episode open · since 27 Sep')
      expect(body).not.toContain('since 2 Aug')
    } finally {
      vi.setSystemTime(new Date(`${SCENARIO_ANCHOR}T15:00:00Z`))
    }
  })
})

describe('the chart body is the record, in two columns', () => {
  it('builds five sections across two columns from six resource types', async () => {
    const { body } = await html('/chart/patient-011')
    const record = chartRecordFor('patient-011')
    expect(record.main.map(s => s.id)).toEqual(['timeline', 'orders'])
    expect(record.side.map(s => s.id)).toEqual(['plans', 'appointments', 'documents'])
    for (const section of [...record.main, ...record.side]) {
      expect(body, section.id).toContain(`id="sect-${section.id}"`)
    }
  })

  it('merges encounters, contacts and procedures into ONE timeline, newest first', async () => {
    // ⚠️ A caring contact and a post-discharge phone call ARE the follow-up —
    // the later pathway stages exist to produce them. Splitting them into
    // "Encounters" and "Messages" buries the part this demo is about under the
    // part every EHR already shows.
    const timeline = chartRecordFor('patient-011').main[0]!
    const types = new Set(timeline.entries.map(e => e.from.split('/')[0]))
    expect(types).toEqual(new Set(['Encounter', 'Communication', 'Procedure']))
    const dates = timeline.entries.map(e => e.iso)
    expect([...dates].sort((a, b) => b.localeCompare(a))).toEqual(dates)
  })

  it('drops an empty COLUMN too, rather than leaving 40% of the chart blank', async () => {
    // ⚠️ patient-014 has encounters and tasks but no plan, no appointment and no
    // document. The two-track grid left its whole right-hand side empty, which
    // reads as a column that failed to load rather than as a record with nothing
    // in it. One column when only one column has content.
    const record = chartRecordFor('patient-014')
    expect(record.main.length).toBeGreaterThan(0)
    expect(record.side).toEqual([])
    //
    // ⚠️ Read from the CLASS ATTRIBUTE, not from the page text. The modifier is
    // also a selector in the stylesheet, which ships on every chart — so
    // `not.toContain('chart-body__cols--single')` is false on every page,
    // including the ones that render two columns correctly.
    const { body } = await html('/chart/patient-014')
    expect(body).toMatch(/class="chart-body__cols chart-body__cols--single"/)
    expect(body.match(/class="chart-body__col"/g)).toHaveLength(1)
    // And patient-011 has both, so it keeps two.
    const { body: maria } = await html('/chart/patient-011')
    expect(maria).toMatch(/class="chart-body__cols"/)
    expect(maria).not.toMatch(/class="chart-body__cols chart-body__cols--single"/)
    expect(maria.match(/class="chart-body__col"/g)).toHaveLength(2)
  })

  it('drops a section rather than drawing an empty one', async () => {
    // ⚠️ Nine of the fourteen have no orders and eleven have no documents. A
    // page of five headings over three empty states is a chart pretending the
    // record is fuller than it is — and on this page that is not a style
    // preference, it is the claim the whole demo rests on.
    const bare = chartRecordFor('patient-004')
    expect([...bare.main, ...bare.side]).toEqual([])
    const { body } = await html('/chart/patient-004')
    expect(body).not.toContain('class="sect"')
    expect(body).not.toContain('Orders and tasks')
    // With no sections at all the whole block goes, not just its contents.
    expect(body).not.toContain('class="chart-body"')
  })

  it('prints the resource’s own status word, because this surface is the EHR', async () => {
    // ⚠️ `check:jargon` covers the guide and the clinical app precisely because
    // those are the surfaces where wire vocabulary does not belong. Here it
    // does: a host that translated FHIR statuses into friendlier words would be
    // hiding the thing the demo exists to show.
    const { body } = await html('/chart/patient-014')
    expect(body).toContain('>in-progress<')
    const { body: maria } = await html('/chart/patient-011')
    expect(maria).toContain('>finished<')
    expect(maria).toContain('>completed<')
  })

  it('colours only the states that are still open', async () => {
    // A timeline where every line is tinted carries the same information as one
    // where none is, and these records are mostly finished work.
    const entries = chartRecordFor('patient-014').main.flatMap(s => s.entries)
    const open = entries.filter(e => e.tone === 'warning').map(e => e.status)
    expect(open).toContain('in-progress')
    expect(entries.filter(e => e.status === 'finished').every(e => e.tone === 'info')).toBe(true)
  })

  it('splits the columns on a CONTAINER query, never on the viewport', async () => {
    // ⚠️ **The rule with the longest history in this file.** The dock is up to
    // 700px of the window and appears when the panel is launched, so the space
    // this grid has is not a function of the viewport at all — a media query
    // would put two columns into a 620px column the moment the panel opened.
    // Two earlier rules here were hand-computed against the viewport and both
    // went wrong, one silently, for every viewer, for months.
    const { body } = await html('/chart/patient-011')
    expect(body).toContain('@container chart-body (min-width: 60rem)')
    expect(body).toContain('container: chart-body / inline-size')
    expect(body).not.toMatch(/@media[^{]*\{\s*\.chart-body__cols/)
  })
})

/**
 * The drivers a clinician records in CAMS Section B, built by the REAL mapper
 * from the IG's example response — so a change to what the app writes is a
 * change to what this chart is tested against, not a hand-typed lookalike.
 */
function camsDriversFor(patientId: string) {
  const qr = {
    ...CAMS_SECTION_B_EXAMPLE,
    id: 'cams-b-chart',
    subject: { reference: `Patient/${patientId}` },
  } as QuestionnaireResponseResource
  const conditions = deriveFromResponse(qr)?.conditions ?? []
  if (conditions.length === 0) throw new Error('the CAMS Section B example derived no drivers')
  return conditions
}

describe('the problem list', () => {
  it('reads a driver in a clinician\'s words: its text, its kind, its date, its status', () => {
    const [driver] = camsDriversFor('patient-011')
    const [line] = problemsOf([driver!])
    expect(line!.title).toBe((driver!.code as { text: string }).text)
    expect(line!.detail).toMatch(/Suicide Driver/)
    // The concept-domain tag rides on every SPiER resource and would say the
    // same thing on every line.
    expect(line!.detail).not.toMatch(/suicide risk/i)
    expect(line!.when).not.toBe('—')
    expect(line).toMatchObject({ status: 'active', tone: 'warning' })
  })

  it('is absent from every bundled chart, because no bundled record holds a problem', () => {
    // The rule `sectionsOf` keeps: no heading over nothing.
    for (const patient of DEMO_PATIENTS) {
      expect(chartRecordFor(patient.id).side.map(s => s.id)).not.toContain('problems')
    }
  })

  it('shows what the panel saved, on THIS chart and nobody else\'s', async () => {
    // The drivers reach this server only through a save.
    const env = fakeStore()
    const drivers = camsDriversFor('patient-011')
    for (const driver of drivers) await env.state.add('patient-011', driver)

    const res = await app.request(`${BASE}/chart/patient-011`, {}, env)
    const body = await res.text()
    expect(body).toContain('id="sect-problems"')
    for (const driver of drivers) expect(body).toContain(esc((driver.code as { text: string }).text))

    const other = await (await app.request(`${BASE}/chart/patient-004`, {}, env)).text()
    expect(other).not.toContain('id="sect-problems"')
  })
})

/** Save a PHQ-9 as the panel does: the form, then the results the real mapper reads from it. */
async function savePhq9(env: ReturnType<typeof fakeStore>, patientId: string) {
  const form = {
    ...PHQ9_EXAMPLE,
    subject: { reference: `Patient/${patientId}` },
    authored: new Date().toISOString(),
  } as QuestionnaireResponseResource
  const saved = await env.state.add(patientId, form as never)
  const results = deriveFromResponse(form)?.observations ?? []
  if (results.length === 0) throw new Error('the PHQ-9 example derived no results')
  for (const result of results) {
    const derivedFrom = [{ reference: `QuestionnaireResponse/${String(saved.id)}` }]
    await env.state.add(patientId, { ...result, derivedFrom } as never)
  }
  return saved
}

/**
 * ⚠️ **The chart is the served record, not the bundled one.** Until 2026-12-23
 * only the problem list read what the panel wrote: a saved PHQ-9 never reached
 * "Recent results", even on a reload, and the header went on saying "Episode
 * open" after the clinician had closed it.
 */
describe('the chart after the panel has written to it', () => {
  async function chartOf(env: ReturnType<typeof fakeStore>, id: string) {
    return (await app.request(`${BASE}/chart/${id}`, {}, env)).text()
  }

  it('shows a saved result, on THIS chart and nobody else\'s', async () => {
    const env = fakeStore()
    const before = await chartOf(env, 'patient-004')
    await savePhq9(env, 'patient-002')

    const body = await chartOf(env, 'patient-002')
    expect(body).toContain('PHQ-9 total score')
    expect(body).not.toContain('No assessment results are on file')
    expect(await chartOf(env, 'patient-004')).toBe(before)
  })

  it('trends a repeated instrument against the bundled one, under one short label', async () => {
    const env = fakeStore()
    // Not one that also scored 18: an unchanged value is not a trend.
    const held = HELD_RESOURCES.find(h => h.resource.valueInteger !== 18
      && JSON.stringify(h.resource.code ?? '').includes('44261-6'))!
    await savePhq9(env, held.patientId)
    const totals = chartRecordFor(held.patientId, await servableFor({ env } as never)).results
      .filter(r => /total score/i.test(r.label))
    expect(totals.map(r => r.label)).toEqual(['PHQ-9 total score'])
    expect(totals[0]!.trend).toContain(`was ${String(held.resource.valueInteger)} on`)
  })

  it('takes a closed episode and a cleared flag out of the header', async () => {
    const env = fakeStore()
    expect(await chartOf(env, 'patient-011')).toContain('Episode open')
    for (const [key, status] of [['EpisodeOfCare/p011-episode', 'finished'], ['Flag/p011-risk-flag', 'inactive']] as const) {
      await env.state.upsert('patient-011', { ...resourceByKeyAsOf(key)!, status } as never)
    }
    const body = await chartOf(env, 'patient-011')
    expect(body).not.toContain('Episode open')
    expect(body).not.toContain('Active suicide-safer care episode')
  })

  it('does not show a result whose form was entered in error', async () => {
    const env = fakeStore()
    const form = await savePhq9(env, 'patient-002')
    await env.state.upsert('patient-002', { ...form, status: 'entered-in-error' })
    expect(await chartOf(env, 'patient-002')).toContain('No assessment results are on file')
  })

  it('shows the higher of two tiers recorded at one instant, whichever is listed first', () => {
    const high = resourceByKeyAsOf('Observation/p011-risk-level-high')!
    const low = {
      ...high,
      id: 'tied-low',
      valueCodeableConcept: { coding: [{ system: 'http://thespierproject.org/fhir/CodeSystem/spier-suicide-risk-tier', code: 'low', display: 'Low risk' }] },
    }
    for (const served of [[high, low], [low, high]]) {
      expect(chartRecordFor('patient-011', served).results.map(r => r.value)).toEqual(['High risk'])
    }
  })

  it('renders a place for each part the page refreshes, on EVERY chart', async () => {
    // The first record saved on a bare chart needs somewhere to go.
    for (const { id } of DEMO_PATIENTS) {
      const { body } = await html(`/chart/${id}`)
      for (const region of LIVE_REGIONS) expect(body, id).toContain(`id="${region}"`)
    }
  })
})

describe('everything SPiER is one area on the chart', () => {
  it('holds the launch AND the recommendations inside a single section', async () => {
    // ⚠️ The defect, reported 2026-09-22: the chart carried a launch card, then an
    // <h2>Recommendations from SPiER</h2> with its own lede and status line, then
    // one bordered card per recommendation with a button of its own — three kinds
    // of container and up to five buttons all saying "open SPiER", spread down
    // the page. The property is containment: the generic launch and every
    // specific one are inside ONE element.
    const { body } = await html('/chart/patient-011')
    const start = body.indexOf('<section class="spier"')
    const end = body.indexOf('</section>', start)
    expect(start).toBeGreaterThan(-1)
    const module = body.slice(start, end)
    for (const part of ['id="open-panel"', 'id="cds-cards"', 'id="cds-cards-more"', 'id="cds-status"', 'id="written-since"']) {
      expect(module, part).toContain(part)
    }
    // And nothing SPiER is left outside it. The old heading is gone rather than
    // duplicated — a second "Recommendations" heading below the module would be
    // the consolidation half-done.
    //
    // ⚠️ The rendered HEADING, not the phrase. The phrase still appears on the
    // page inside a CSS comment explaining what this module replaced, because
    // these stylesheets are template literals that ship to the browser comments
    // and all — so `not.toContain('Recommendations from SPiER')` fails on a page
    // that is entirely correct.
    expect(body).not.toContain('<h2>Recommendations from SPiER</h2>')
    expect(body.slice(end)).not.toContain('id="cds-')
  })

  it('nests the specific recommendations as launch options under the generic one', async () => {
    // The shape of a row: the act as its title, the trigger under it, and ONE
    // compact launch at the end. Read from the client module, which is what
    // builds them — the markup ships two empty lists.
    const module = await clientModule('/chart/patient-011')
    expect(module).toContain('rec__title')
    expect(module).toContain('rec__why')
    expect(module).toContain('btn btn--smart')
    // ⚠️ A row is not a card. `.card` gave every recommendation the same border
    // and weight as the module containing it, which is what made a chart with
    // three of them read as four competing offers.
    expect(module).not.toContain("'card card--'")
  })

  it('ranks by the spec’s `indicator`, never by SPiER’s own extension', () => {
    // ⚠️ **This was written the other way first and #581 had already settled
    // it.** Ranking on `spier-primary` — the pathway evaluator's mark for the
    // next step — makes THIS HOST'S CHART depend on a vendor extension to render
    // its own page, which is precisely the claim a mock EHR exists to avoid
    // making. `indicator` is in the CDS Hooks spec, so any service gets ranked
    // and an adopter reading this page as an example is shown a dependency they
    // can satisfy.
    //
    // ⚠️ Asserted against the FUNCTION, not against the built bundle. The first
    // version of this test grepped the minified client module for the source
    // expression, which is a test of the minifier: it would have passed with the
    // rule deleted and the expression left in a comment.
    const urgent = { indicator: 'critical' }
    const due = { indicator: 'warning' }
    const note = { indicator: 'info' }
    expect(rankCards([note, urgent, due])).toEqual({ primary: [urgent], rest: [due, note] })
  })

  it('keeps the service’s own order within one level of urgency', () => {
    // A stable sort is where SPiER's ranking survives without being read: its
    // primary card is the first of its tier, so it stays first.
    const first = { indicator: 'warning', id: 1 }
    const second = { indicator: 'warning', id: 2 }
    expect(rankCards([first, second]).primary).toEqual([first])
    // An unknown indicator sorts last rather than throwing — a service may add
    // one, and a card this host cannot rank is still a card it must show.
    const odd = { indicator: 'advisory' }
    expect(rankCards([odd, first]).primary).toEqual([first])
    expect(rankCards([odd, first]).rest).toEqual([odd])
  })

  it('promotes exactly one card, and answers an empty response with nothing', () => {
    // ⚠️ The module's surface answers "what is next", singular. Two rows there
    // is the "four equally loud things to press" defect this consolidation
    // removed — so a tie does not promote both.
    const tie = [{ indicator: 'warning' }, { indicator: 'warning' }]
    expect(rankCards(tie).primary).toHaveLength(1)
    expect(rankCards(tie).rest).toHaveLength(1)
    expect(rankCards([])).toEqual({ primary: [], rest: [] })
  })

  it('offers the nested drawer and both no-cards answers in the client module', async () => {
    const module = await clientModule('/chart/patient-011')
    expect(module).toContain('Also due (')
    // A service that returns no cards is an ANSWER, not a failure, and a call
    // that failed is a failure — both have to reach the page, because a blank
    // area explains neither.
    expect(module).toContain('nothing outstanding for this patient')
    // #581's wording: it names the hop this host was on, because "the service
    // refused my identity" and "this host never got there" are the two failures
    // a reader has to tell apart.
    expect(module).toContain('could not get recommendations')
  })

  it('ships the "Also due" drawer closed, and hidden until it has something in it', async () => {
    const { body } = await html('/chart/patient-011')
    // An empty disclosure is a promise of content that is not there, so the
    // markup hides it and the client unhides it only once it has filled it.
    expect(body).toMatch(/<details class="recs-more" id="cds-more" hidden>/)
    expect(body).not.toMatch(/<details class="recs-more"[^>]*\sopen/)
  })
})

describe('the chart leads with the launch, and carries no controls', () => {
  it('puts the launch CTA directly under the banner, before everything else', async () => {
    // ⚠️ The property, stated as an ordering rather than as styling. This button
    // used to be the LAST element on the page — below the CDS cards, the
    // capability switch and the FHIRcast log, under an <h2>Activity</h2>. Same
    // defect as the old front door: the one thing to do here was the last thing
    // you would find.
    //
    // ⚠️ The header anchor is asserted to EXIST before it is compared against.
    // This test read `class="banner"` for a while after the header was rebuilt
    // as `.chart-header`, and `indexOf` returned -1: every launch offset is
    // greater than -1, so the ordering rule passed while checking nothing. A
    // missing anchor has to fail the test rather than satisfy it.
    const { body } = await html('/chart/patient-011')
    const header = body.indexOf('class="chart-header"')
    expect(header).toBeGreaterThan(-1)
    const launch = body.indexOf('id="open-panel"')
    expect(launch).toBeGreaterThan(-1)
    expect(launch).toBeGreaterThan(header)
    // ⚠️ Both anchors are asserted to exist, for the reason above: this test
    // compared against `indexOf('Recommendations from SPiER')` until that
    // heading was absorbed into the SPiER module, and -1 is less than every
    // offset — so the rule would have inverted silently.
    const recs = body.indexOf('id="cds-cards"')
    const shared = body.indexOf('Shared context')
    expect(recs).toBeGreaterThan(-1)
    expect(shared).toBeGreaterThan(-1)
    expect(launch).toBeLessThan(recs)
    expect(launch).toBeLessThan(shared)
  })

  it('says what launching does, in the host’s words, with the patient’s story', async () => {
    // The lede used to describe the protocol ("over a real SMART handshake —
    // authorize, read this server's FHIR API…"). A viewer needs the task: what
    // opens, what it shows, what happens to what they record.
    const { body } = await html('/chart/patient-011')
    expect(body).toContain('Open SPiER for Maria Alvarez')
    expect(body).toContain('written\n            back to this chart')
    expect(body).toContain(storyOf('patient-011').story)
  })

  it('keeps the evidence — endpoint, write log, FHIRcast — in a closed "under the hood" drawer', async () => {
    // Nothing removed, everything demoted. The endpoint URL, the hub topic and
    // the announce control used to sit inline at the same weight as the launch
    // button; they are all still on the page, one click away.
    const { body } = await html('/chart/patient-011')
    const hood = body.indexOf('<details class="hood"')
    expect(hood).toBeGreaterThan(body.indexOf('id="cds-cards"'))
    expect(body).not.toMatch(/<details class="hood"[^>]*\sopen/)
    for (const evidence of ['id="dock-sent"', 'id="writes-summary"', 'id="cast-status"', 'id="cast-form"', 'id="cast-log"', 'Demonstration host only']) {
      expect(body.indexOf(evidence), evidence).toBeGreaterThan(hood)
    }
    // The launch-context readout (#dock-sent) is evidence too, and it used to be a
    // permanent footer INSIDE the dock — 73px of the panel's height spent on
    // `patient=… hub.topic=…` for the whole session. It lives in the drawer now;
    // the dock keeps only the frame and a place for a launch error to show.
    const dockStart = body.indexOf('<aside class="panel-dock')
    const dockEnd = body.indexOf('</aside>', dockStart)
    expect(dockStart).toBeGreaterThan(-1)
    expect(body.slice(dockStart, dockEnd)).not.toContain('id="dock-sent"')
    expect(body.slice(dockStart, dockEnd)).toContain('id="dock-error"')
    // The CDS cards themselves stay OUT of the drawer: they are the second
    // launch path, and a launch path is not evidence.
    expect(body.indexOf('id="cds-cards"')).toBeLessThan(hood)
  })

  it('offers NO capability switch — that is operator equipment, and lives on /settings', async () => {
    // ⚠️ This inverts an earlier decision on purpose, and the reason it is safe
    // now is the Durable Object. When the switch was added here the live profile
    // lived in module memory (per-isolate), so flipping it elsewhere could leave
    // the panel told something different from what the presenter said. It is
    // durable now, so a second tab on /settings changes what THIS chart's panel
    // reads from /metadata.
    const chart = await html('/chart/patient-011')
    const settings = await html('/settings')
    expect(chart.body).not.toContain('data-profile=')
    expect(chart.body).not.toContain('/_admin/capabilities')
    expect(await clientModule('/chart/patient-011')).not.toContain('/_admin/capabilities')
    expect(settings.body).toContain('data-profile="full"')
    // The PUT that flips it is code, so it is in the settings module.
    expect(await clientModule('/settings')).toContain('/_admin/capabilities')
    // …and the chart says where the controls went, rather than dropping them.
    expect(chart.body).toContain('href="/settings"')
  })

  it('offers no panel-width switcher; /settings owns the preference', async () => {
    const chart = await html('/chart/patient-011')
    const settings = await html('/settings')
    expect(chart.body).not.toContain('data-width=')
    for (const px of [380, 470, 700]) {
      expect(settings.body).toContain(`data-width="${px}"`)
    }
    // Every viewer who never opens /settings gets the middle one. The key and
    // the default reach the chart's module as DATA, in the page's JSON config
    // block, so they are still on the page.
    expect(chart.body).toContain('spier-mock-ehr:panel-width')
    expect(chart.body).toContain('470')
    // ⚠️ A TEXT assertion on the guard, and labelled as one: the stored value is
    // interpolated into an inline style, so an unvalidated read is how a
    // preference becomes a style injection. Only the three measured widths are
    // honored. Verified for real in a browser (a stored
    // `999px; background:url(x)` renders at 470px); this is what keeps the guard
    // from being deleted as noise. It is code, so it is read from the chart's
    // client module rather than from the markup.
    expect(await clientModule('/chart/patient-011')).toContain('PANEL_WIDTHS.indexOf(raw) === -1')
  })

  it('takes over the screen below 60rem — fixed, full-viewport, with a labelled way back to the chart', async () => {
    // ⚠️ Measured on the deployed host at 375×812 (2026-09-21): the narrow-screen
    // rule made the dock `position: static` and wrapped it under the chart
    // column, so pressing Launch SPiER grew the document from 886px to 1536px and
    // put the dock's top edge at 874px — in an 867px viewport. Nothing on screen
    // changed. jsdom computes no layout, so this pins the PROPERTY that
    // measurement found missing: inside the narrow-screen media query the dock is
    // fixed, fills the viewport and sits above the sticky app bar. The rule is
    // read out of the page's CSS by its selector so a later refactor that keeps
    // the class but drops the media query fails here.
    const { body } = await html('/chart/patient-011')
    const media = body.indexOf('@media (max-width: 60rem)')
    expect(media).toBeGreaterThan(-1)
    const block = body.slice(media, body.indexOf('}\n  }', media))
    const dock = block.slice(block.indexOf('.panel-dock {'))
    expect(dock).toMatch(/position:\s*fixed/)
    expect(dock).toMatch(/inset:\s*0;/)
    expect(dock).toMatch(/height:\s*100dvh/)
    expect(dock).not.toMatch(/position:\s*static/)
    // Above the app bar (z-index 10), which is the only other stacked thing.
    const z = /z-index:\s*(\d+)/.exec(dock)
    expect(z && Number(z[1])).toBeGreaterThan(10)
    // A takeover owes a way back, in words (Brad, 2026-09-21: "as long as it's
    // clear how to navigate back to the patient chart"). It is the SAME button
    // the desktop dock closes with, so one handler serves both renderings.
    const dockStart = body.indexOf('<aside class="panel-dock')
    const dockMarkup = body.slice(dockStart, body.indexOf('</aside>', dockStart))
    expect(dockMarkup).toContain('id="close-panel"')
    expect(dockMarkup).toContain('Back to chart')
    expect(dockMarkup).toMatch(/aria-label="Close SPiER and return to the chart"/)
    // And the launch card no longer promises a layout that is only true on a
    // desktop: "beside the chart" was a lie on every phone.
    expect(body).not.toContain('beside the chart')
    expect(body).toContain('Opens in a panel on this chart')
  })

  it('keeps the server’s own account of what was written — a readout, not a control', async () => {
    // Deliberately a second statement about the same event: the panel's
    // scorecard is SPiER reporting on itself, and one source cannot corroborate
    // anything. So this survived the controls' removal while the reset button,
    // which is an action, did not.
    const chart = await html('/chart/patient-011')
    expect(chart.body).toContain('id="writes-summary"')
    expect(await clientModule('/chart/patient-011')).toContain('/_admin/writes')
    expect(chart.body).not.toContain('id="reset-writes"')
    expect((await html('/settings')).body).toContain('id="reset-writes"')
  })

  it('says on the CHART when it has been written to, outside the drawer', async () => {
    // ⚠️ The defect (audit §1.3): the launch card's story is static prose about
    // the fixture while writes persist for every later visitor, so Marcus Chen
    // reads as "nothing on file" and opens at step 3. The correction has to be
    // where the contradiction is — a presenter meeting him mid-day must not
    // have to open a drawer to find out why.
    const chart = await html('/chart/patient-002')
    const hood = chart.body.indexOf('<details class="hood"')
    const line = chart.body.indexOf('id="written-since"')
    expect(line).toBeGreaterThan(-1)
    expect(line).toBeLessThan(hood)
    // Under the lede, inside the SPiER module — not a banner of its own.
    const lede = chart.body.indexOf('class="spier__lede"')
    const recs = chart.body.indexOf('id="cds-cards"')
    expect(lede).toBeGreaterThan(-1)
    expect(recs).toBeGreaterThan(-1)
    expect(lede).toBeLessThan(line)
    expect(line).toBeLessThan(recs)
    // Hidden until there is something to say. A chart nobody has written to
    // must not carry an empty warning rule.
    expect(chart.body).toMatch(/id="written-since" hidden/)

    // The count comes from the PER-PATIENT log. The whole-store number is the
    // operator's and cannot answer "has anyone written to this chart".
    const module = await clientModule('/chart/patient-002')
    expect(module).toMatch(/\/_admin\/writes\?patient=/)
    expect(module).toContain('added or changed since the demo data was last reset')
    // The log holds no author and no visit, so the line may not name one: it
    // called a record saved a moment ago the work of "an earlier demo".
    expect(module).not.toMatch(/earlier (demo|visitor)/)
  })

  it('states what the service says in the recommendation row, and retires the fixture sentence', async () => {
    // The reason to press Launch SPiER, stated for THIS patient rather than in
    // general (2026-09-22). The server cannot render it — it is the CDS
    // service's answer and arrives after the page — so the client module fills
    // it from the top card.
    //
    // ⚠️ **This was a reserved `#launch-state` line beside the button (#581),
    // and the module's first row is now the same card said better**: the
    // summary, a line of the detail AND a button that opens the panel on it.
    // Two of them, two elements apart, is one recommendation stated twice. What
    // #581's rule protected survives and is asserted here — the static fixture
    // sentence must yield to the live record, because the two are one claim in
    // two tenses with nothing saying which is current.
    const chart = await html('/chart/patient-002')
    expect(chart.body).toContain('id="launch-story"')
    // Hidden by the module, not removed by the page: when the service cannot be
    // reached the fixture sentence is all there is, and that is the right
    // fallback.
    expect(chart.body).not.toMatch(/id="launch-story"[^>]*hidden/)

    const module = await clientModule('/chart/patient-002')
    expect(module).toContain('launch-story')
    // ⚠️ Asserted from BOTH sides. The failure this catches is a rename on one
    // side only: the page would carry a span nothing ever hides and the module
    // would silently do nothing, and neither half is wrong on its own.
    expect(module).toContain('hidden = true')
  })
})

/**
 * The worklist launch (#401) — `/_admin/launch` with no patient.
 *
 * ⚠️ The explicit flag is the subject here. `userScoped: true` rather than "no
 * `patient` in the body", because a caller that simply forgot to send one would
 * otherwise be handed a launch context that authorizes reads across every
 * patient on the server, with nothing in the response telling it so.
 */
describe('POST /_admin/launch — the worklist launch', () => {
  async function mint(payload: Record<string, unknown>) {
    const res = await app.request(`${BASE}/_admin/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    return {
      res,
      body: (await res.json()) as {
        launch?: string
        launchUrl?: string
        patient?: string
        userScoped?: boolean
        error?: string
      },
    }
  }

  it('mints a launch with no patient when asked explicitly', async () => {
    const { res, body } = await mint({ userScoped: true })
    expect(res.status).toBe(200)
    expect(body.userScoped).toBe(true)
    // Reported as absent rather than '', matching what /token does with the
    // same context.
    expect('patient' in body).toBe(false)
    expect(new URL(body.launchUrl!).searchParams.get('launch')).toBe(body.launch)
  })

  it('is still an EHR launch — iss + launch, not a standalone redirect', async () => {
    // The mock does not advertise `launch-standalone`, so the worklist app is
    // launched the same way the chart is: the host mints the context and opens
    // the app's launch_uri.
    const { body } = await mint({ userScoped: true, embed: true })
    const url = new URL(body.launchUrl!)
    expect(url.searchParams.get('iss')).toBe(`${BASE}/fhir`)
    expect(url.searchParams.get('launch')).toBeTruthy()
    expect(url.searchParams.get('embed')).toBe('1')
  })

  it('refuses a body asking for both a patient and a worklist launch', async () => {
    const { res, body } = await mint({ userScoped: true, patient: 'patient-011' })
    expect(res.status).toBe(400)
    expect(body.error).toContain('not both')
  })

  it('still rejects an unknown patient on the chart path', async () => {
    // Guards the branch order: the `userScoped` check must not have skipped the
    // patient-existence check for ordinary launches.
    const { res } = await mint({ patient: 'patient-999' })
    expect(res.status).toBe(400)
  })
})

/**
 * The measures launch — a worklist launch that names a tool.
 *
 * ⚠️ It exists because the sidebar stopped offering an in-app "Demo measures"
 * route (*"the Demo chart, Demo caseload, Demo measures should all explicitly be
 * launched in the mock EHR"* — Brad, 2026-09-09), and this host had **no visible
 * path to the measure dashboard at all**: `open-measures` was reachable only
 * through the operator page's intent datalist. Removing the in-app row without
 * this would have made the page unreachable for anyone not reading `/settings`.
 */
describe('POST /_admin/launch — a worklist launch carrying an intent', () => {
  async function mint(payload: Record<string, unknown>) {
    const res = await app.request(`${BASE}/_admin/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    return { res, body: (await res.json()) as { launch?: string; launchUrl?: string } }
  }

  it('offers both launches on the front door, and only the caseload is primary', async () => {
    const { body } = await html('/')
    // Renamed 2026-09-17: the summary is framed on the page, so this button is
    // the way to the FULL caseload rather than the only way to the caseload.
    expect(body).toContain('Open the full caseload')
    expect(body).toContain('Launch measures')
    // Same handler for both; the intent is what differs, and it is an attribute
    // rather than a second code path.
    expect(body).toContain('data-intent="open-measures"')
    expect(await clientModule('/')).toMatch(/button\.getAttribute\(["']data-intent["']\)/)
  })

  it('carries the intent in the launch CONTEXT, not in the URL', async () => {
    // ⚠️ The distinction that makes this a SMART parameter rather than our own
    // convention: the host mints it into the context, `/token` returns it, and
    // the app resolves it through the tool catalog. A tool named in the query
    // string would be SPiER talking to itself.
    const { res, body } = await mint({ userScoped: true, intent: 'open-measures' })
    expect(res.status).toBe(200)
    const url = new URL(body.launchUrl!)
    expect(url.searchParams.has('intent')).toBe(false)
    expect(url.searchParams.get('launch')).toBe(body.launch)
    expect(url.hash).toBe('#/launch')
  })
})
