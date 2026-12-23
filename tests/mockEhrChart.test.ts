/**
 * @vitest-environment jsdom
 *
 * The mock EHR chart and its CDS cards follow the record while the page is open —
 * `services/mock-ehr/src/client/chart.ts`, run whole against a stub host.
 *
 * ⚠️ **Here, not beside its subject**, because it needs a DOM and the Workers'
 * dev dependencies are one set across all four services (`check:toolchain`):
 * jsdom is a root dependency, and adding it to one service is the drift that
 * gate exists to fail.
 *
 * ⚠️ The whole module, not only its helper: the defect was that the page asked
 * once and never again, which is wiring, and a unit test of a renderer passes
 * with the wiring missing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChartClientConfig } from '../services/mock-ehr/src/client/types'

const CONFIG: ChartClientConfig = {
  patient: { id: 'patient-x', mrn: 'MRN-X', given: 'Test', family: 'Patient' },
  mrnSystem: 'urn:test',
  cdsEndpoint: 'https://cds.test/cds-services/spier-patient-view',
  panelOrigin: 'https://panel.test',
  panelWidths: [380, 470, 700],
  defaultPanelWidth: 470,
  panelWidthKey: 'test:width',
}

/** The three regions the server draws from the record, reduced to a line each. */
function chart(chip: string, result: string, section: string) {
  return `<div id="chart-chips"><span>${chip}</span></div>
  <div id="chart-results"><p>${result}</p></div>
  <div id="chart-body-anchor"><p>${section}</p></div>`
}

const PAGE = `
  <script id="spier-page-config" type="application/json">${JSON.stringify(CONFIG)}</script>
  <button id="open-panel"></button><span id="launch-story">Nothing on file.</span>
  <p id="written-since" hidden></p>
  <ul id="cds-cards"></ul>
  <details id="cds-more" hidden><summary id="cds-more-summary">Also due</summary><ul id="cds-cards-more"></ul></details>
  <p id="cds-status">Asking</p>
  ${chart('Episode open', 'PHQ-9 total 4', 'Care plan')}
  <aside id="dock" hidden><button id="close-panel"></button><iframe id="panel"></iframe>
    <span id="dock-context"></span><p id="dock-sent"></p><p id="dock-error" hidden></p></aside>
  <p id="writes-summary"></p><p id="cast-status"></p><form id="cast-form"></form><ul id="cast-log"></ul>`

const card = (summary: string, indicator = 'warning') => ({ summary, indicator, links: [] })
type Card = ReturnType<typeof card>

/** What the host answers, changed by each test as the record changes. */
const host = { version: 'v1', cards: [] as Card[], cdsStatus: 200, cdsCalls: 0, chart: '', chartStatus: 200, chartCalls: 0 }
/** Set to hold CDS answers back, so a test can deliver them out of order. */
let held: Array<() => void> | null = null

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

async function answer(url: string): Promise<Response> {
  if (url.startsWith('/_admin/writes')) return json({ count: 1, byType: { Observation: 1 }, version: host.version })
  if (url === '/chart/patient-x') {
    host.chartCalls += 1
    return new Response(`<!doctype html><body>${host.chart}</body>`, { status: host.chartStatus })
  }
  if (url === '/_admin/launch') return json({ launchUrl: 'about:blank' })
  if (url === '/_admin/cds') {
    host.cdsCalls += 1
    const res = host.cdsStatus === 200 ? json({ cards: host.cards }) : json({ error: 'down' }, host.cdsStatus)
    if (held) await new Promise<void>(done => held!.push(done))
    return res
  }
  return json({}, 503) // The FHIRcast hub, which this file is not about.
}

const summaries = (list: string) => [...document.querySelectorAll(`#${list} .rec__title`)].map(n => n.textContent)
const status = () => document.getElementById('cds-status')!
const more = () => document.getElementById('cds-more') as HTMLDetailsElement
const settle = () => vi.advanceTimersByTimeAsync(0)
const poll = () => vi.advanceTimersByTimeAsync(4000)

async function openChart(cards: Card[], { panel = true } = {}) {
  host.cards = cards
  await import('../services/mock-ehr/src/client/chart')
  await settle()
  if (panel) document.getElementById('open-panel')!.click()
  await settle()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetModules()
  Object.assign(host, { version: 'v1', cards: [], cdsStatus: 200, cdsCalls: 0, chartStatus: 200, chartCalls: 0 })
  host.chart = chart('Episode open', 'PHQ-9 total 4', 'Care plan')
  held = null
  document.body.innerHTML = PAGE
  vi.stubGlobal('fetch', vi.fn((url: string) => answer(url)))
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the CDS cards while the chart is open', () => {
  it('replaces them when the record changes', async () => {
    await openChart([card('Screen'), card('Call', 'info')])
    expect(summaries('cds-cards')).toEqual(['Screen'])
    expect(summaries('cds-cards-more')).toEqual(['Call'])

    Object.assign(host, { version: 'v2', cards: [card('Assess', 'critical')] })
    await poll()
    expect(summaries('cds-cards')).toEqual(['Assess'])
    expect(summaries('cds-cards-more')).toEqual([])
    expect(more().hidden).toBe(true)
  })

  it('does not ask again while the record is unchanged', async () => {
    await openChart([card('Screen')])
    await poll()
    await poll()
    expect(host.cdsCalls).toBe(1)
  })

  it('leaves the rows alone when the new answer is the same', async () => {
    await openChart([card('Screen'), card('Call', 'info')])
    const row = document.querySelector('#cds-cards .rec')
    more().open = true
    host.version = 'v2'
    await poll()
    expect(host.cdsCalls).toBe(2)
    expect(document.querySelector('#cds-cards .rec')).toBe(row)
    expect(more().open).toBe(true)
  })

  it('clears them, and says so, once nothing is outstanding', async () => {
    await openChart([card('Screen')])
    Object.assign(host, { version: 'v2', cards: [] })
    await poll()
    expect(summaries('cds-cards')).toEqual([])
    expect(status().hidden).toBe(false)
    expect(status().textContent).toContain('nothing outstanding')
  })

  it('shows cards that arrive after an empty answer', async () => {
    await openChart([])
    expect(status().textContent).toContain('nothing outstanding')
    Object.assign(host, { version: 'v2', cards: [card('Assess')] })
    await poll()
    expect(summaries('cds-cards')).toEqual(['Assess'])
    expect(status().hidden).toBe(true)
  })

  it('checks once more as the panel closes, when the polling stops', async () => {
    await openChart([card('Screen')])
    Object.assign(host, { version: 'v2', cards: [card('Assess')] })
    document.getElementById('close-panel')!.click()
    await settle()
    expect(summaries('cds-cards')).toEqual(['Assess'])
  })

  it('says the cards may be out of date when a refresh fails, and tries again', async () => {
    await openChart([card('Screen')])
    Object.assign(host, { version: 'v2', cdsStatus: 502 })
    await poll()
    expect(summaries('cds-cards')).toEqual(['Screen'])
    expect(status().hidden).toBe(false)
    expect(status().textContent).toMatch(/out of date.*HTTP 502 — down/)

    Object.assign(host, { cdsStatus: 200, cards: [card('Assess')] })
    await poll()
    expect(summaries('cds-cards')).toEqual(['Assess'])
    expect(status().hidden).toBe(true)
  })

  it('keeps the newest answer when an older one arrives last', async () => {
    await openChart([card('Screen')])
    held = []
    Object.assign(host, { version: 'v2', cards: [card('Older')] })
    await poll()
    Object.assign(host, { version: 'v3', cards: [card('Newer')] })
    await poll()
    held[1]()
    await settle()
    held[0]()
    await settle()
    expect(summaries('cds-cards')).toEqual(['Newer'])
  })

  it('still asks once on a chart whose write log cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => url.startsWith('/_admin/writes') ? Promise.resolve(json({}, 503)) : answer(url)))
    await openChart([card('Screen')])
    await poll()
    expect(summaries('cds-cards')).toEqual(['Screen'])
    expect(host.cdsCalls).toBe(1)
  })
})

describe('the chart itself while it is open', () => {
  const regions = () => ['chart-chips', 'chart-results', 'chart-body-anchor']
    .map(id => document.getElementById(id)!.textContent?.trim())

  it('takes its header, results and sections again when the record changes', async () => {
    await openChart([])
    Object.assign(host, { version: 'v2', chart: chart('', 'PHQ-9 total 18', 'Problem') })
    await poll()
    expect(regions()).toEqual(['', 'PHQ-9 total 18', 'Problem'])
  })

  it('leaves the panel and any unchanged part alone', async () => {
    await openChart([])
    const frame = document.getElementById('panel')
    const plan = document.querySelector('#chart-body-anchor p')
    Object.assign(host, { version: 'v2', chart: chart('Episode open', 'PHQ-9 total 18', 'Care plan') })
    await poll()
    expect(document.getElementById('panel')).toBe(frame)
    expect(document.querySelector('#chart-body-anchor p')).toBe(plan)
  })

  it('does not ask again while the record is unchanged', async () => {
    await openChart([])
    await poll()
    await poll()
    expect(host.chartCalls).toBe(1)
  })

  it('keeps what it shows when a refresh fails, and tries again', async () => {
    await openChart([])
    Object.assign(host, { version: 'v2', chart: chart('', 'PHQ-9 total 18', 'Problem'), chartStatus: 500 })
    await poll()
    expect(regions()).toEqual(['Episode open', 'PHQ-9 total 4', 'Care plan'])
    host.chartStatus = 200
    await poll()
    expect(regions()).toEqual(['', 'PHQ-9 total 18', 'Problem'])
  })
})
