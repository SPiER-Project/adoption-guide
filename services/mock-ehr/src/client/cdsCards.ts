/**
 * The chart's CDS cards: drawing them, and asking for them again when the
 * record they were built from changes.
 *
 * ⚠️ **The page asked once, on load, until 2026-12-23.** The write log and the
 * problem list were already polled, so after a screen was saved in the panel
 * the chart showed the new record beside a card still asking for that screen,
 * until a reload that also reloads the panel.
 */
import { must } from './config'
import { rankCards } from './cdsRanking'

interface CdsLink { type?: string; label: string; url?: string; appContext?: string }
export interface CdsCard {
  summary?: string
  detail?: string
  indicator?: string
  source?: { label?: string }
  links?: CdsLink[]
}

/** Open the panel on what a card's own button names. */
type Launch = (intent: string | null, label: string) => void

/**
 * One recommendation, as a ROW inside the SPiER module.
 *
 * ⚠️ **It was a `.card` in a stack of cards, and that is the defect this
 * replaces.** Each recommendation had the same border, background and weight as
 * the launch card above it, so a chart with three of them offered a clinician
 * four equally loud things to press. Here the act is the row's title, the
 * trigger is the line under it, and the launch is one compact button at the end
 * — and only the primary one is on the page's surface at all.
 */
function recRow(card: CdsCard, launch: Launch): HTMLLIElement {
  const li = document.createElement('li')
  li.className = 'rec rec--' + (card.indicator || 'info')

  const text = document.createElement('div')
  text.className = 'rec__text'

  const summary = document.createElement('p')
  summary.className = 'rec__title'
  summary.textContent = card.summary || ''
  text.appendChild(summary)

  if (card.detail) {
    const detail = document.createElement('p')
    detail.className = 'rec__why'
    // Rendered as text, not markdown: the spec allows GFM in the detail field
    // and a markdown renderer is not worth shipping to prove a launch works.
    detail.textContent = card.detail
    text.appendChild(detail)
  }
  li.appendChild(text)

  // ⚠️ The source label used to be a third line on every card — "Source: SPiER
  // Suicide-Safer Pathway", repeated once per recommendation, under a module
  // whose bar already says SPiER. It is the row's title attribute now: still
  // reachable, no longer said three times.
  li.title = 'Source: ' + (card.source?.label || 'unknown')

  const links = card.links ?? []
  if (links.length > 0) {
    const row = document.createElement('div')
    row.className = 'rec__actions'
    for (const link of links) {
      if (link.type === 'smart') {
        // The host mints the launch — the card supplies the app's launch URL
        // and its appContext, never OAuth parameters.
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'btn btn--smart'
        btn.textContent = link.label
        btn.addEventListener('click', () => { launch(intentOf(link), link.label) })
        row.appendChild(btn)
      } else {
        // type: "absolute" — a plain deep link. Opened in a new tab rather
        // than the panel: it is not a SMART launch and carries no context.
        const a = document.createElement('a')
        a.href = link.url ?? '#'
        a.target = '_blank'
        a.rel = 'noopener'
        a.textContent = link.label + ' ↗'
        row.appendChild(a)
      }
    }
    li.appendChild(row)
  }
  return li
}

/**
 * The recommendations, ranked: the primary one on the surface, the rest nested.
 * The ranking rule itself is `rankCards` (cdsRanking.ts), which is a module of
 * its own so it can be tested without a DOM.
 *
 * Called again whenever the record changes, so it replaces what is there. The
 * rows are rebuilt only when what they show differs: most changes to a chart do
 * not change its cards, and rebuilding would drop the reader's focus for
 * nothing. Compared on the drawn fields, because a service may give a card a
 * new `uuid` on every call.
 */
export function renderCards(cards: CdsCard[], launch: Launch): void {
  const status = must('cds-status')
  const primaryList = must('cds-cards')
  const moreList = must('cds-cards-more')
  const more = must<HTMLDetailsElement>('cds-more')

  // Quiet once there is something on screen: "3 cards returned" is a fact about
  // a protocol, not about this patient. It speaks when there is nothing to show
  // or the call failed, the two cases a blank area cannot explain.
  status.hidden = cards.length > 0
  if (cards.length === 0) {
    // The evaluator's own answer, not an error: a patient with nothing
    // outstanding gets no action card at all.
    status.textContent = 'SPiER has nothing outstanding for this patient.'
  }

  const signature = JSON.stringify(cards.map(c => [c.summary, c.detail, c.indicator, c.source?.label, c.links]))
  if (primaryList.dataset.cards === signature) return
  primaryList.dataset.cards = signature

  const { primary, rest } = rankCards(cards)
  primaryList.replaceChildren(...primary.map(card => recRow(card, launch)))
  moreList.replaceChildren(...rest.map(card => recRow(card, launch)))
  must('cds-more-summary').textContent = `Also due (${rest.length})`
  more.hidden = rest.length === 0

  if (cards.length === 0) return

  // ⚠️ The fixture sentence in the lede is now the stale half of one claim.
  // `storyOf(patient.id).story` is static prose about the scenario ("No
  // suicide-risk screening on file") and the row above is the live record;
  // both would say one thing twice, in two tenses, with nothing saying which is
  // current. Hidden rather than removed: when the service cannot be reached the
  // fixture sentence is all there is, and that is the right fallback.
  const story = document.getElementById('launch-story')
  if (story) story.hidden = true
}

/**
 * Ask for the cards when, and only when, the record has changed.
 *
 * The returned function takes the record's version, as the write log reports it,
 * and is safe to call on every poll. `null` means the version could not be read:
 * the first call still asks, because a chart with no readable write log still
 * has recommendations, and later ones do nothing.
 *
 * A failed request is forgotten, so the next poll tries again. An answer that a
 * newer request has overtaken is dropped.
 */
export function cardRefresher(
  load: () => Promise<CdsCard[]>,
  show: (cards: CdsCard[]) => void,
  fail: (error: unknown) => void,
): (version: string | null) => Promise<void> {
  let asked = false
  let askedFor: string | null = null
  let latest = 0
  return async (version) => {
    if (asked && (version === null || version === askedFor)) return
    asked = true
    askedFor = version
    const call = ++latest
    try {
      const cards = await load()
      if (call === latest) show(cards)
    } catch (error) {
      if (call !== latest) return
      asked = false
      fail(error)
    }
  }
}

/** appContext is a JSON string per the CDS Hooks spec; tolerate anything else. */
function intentOf(link: CdsLink): string | null {
  if (!link.appContext) return null
  try {
    const parsed = JSON.parse(link.appContext) as { intent?: unknown }
    return typeof parsed.intent === 'string' ? parsed.intent : null
  } catch {
    return null
  }
}
