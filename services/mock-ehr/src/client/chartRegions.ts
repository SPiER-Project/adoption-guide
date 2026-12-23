/**
 * The parts of the chart drawn from the patient's record, kept current while
 * the panel is open.
 *
 * A reload would do it, and would also reload the panel's frame, which is the
 * one thing a clinician mid-form cannot afford. So the page asks for ITSELF
 * again when the record changes, and takes these regions from the answer.
 *
 * ⚠️ **One renderer, the server's.** The problem list used to have a second one
 * here, built node by node from its own endpoint, and it was the only section
 * that moved: a saved result, a closed episode and a new task each needed
 * another copy. The markup is this host's own page, escaped where it is
 * rendered, so parsing it trusts nothing the first load did not. That is the
 * difference from `renderInline`, which composes text in the browser.
 */
import { LIVE_REGIONS } from './types'
import { must } from './config'

/** This chart as the server would render it now. */
export async function loadChart(patientId: string): Promise<Document> {
  const res = await fetch('/chart/' + encodeURIComponent(patientId))
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return new DOMParser().parseFromString(await res.text(), 'text/html')
}

/** Take each region from `next`. One that has not changed keeps its nodes, so nothing is re-announced. */
export function showChart(next: Document): void {
  const fresh = LIVE_REGIONS.map((id) => {
    const region = next.getElementById(id)
    if (!region) throw new Error(`#${id} is missing from the refreshed chart`)
    return region
  })
  for (const region of fresh) {
    const current = must(region.id)
    if (current.innerHTML !== region.innerHTML) current.replaceChildren(...region.childNodes)
  }
}
