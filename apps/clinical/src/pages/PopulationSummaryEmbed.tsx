/**
 * PopulationSummaryEmbed — the caseload summary and alerts, and nothing else.
 *
 * ── Why this route exists ───────────────────────────────────────────────────
 *
 * The mock EHR's front door used to frame the whole Population lens as an
 * "embedded worklist", which put **two patient lists on one page**: the host's
 * own demographics table and SPiER's sortable caseload inside the iframe. The
 * frame was duplicating the list beside it, and the row clicks inside it went
 * nowhere the demo cares about — they navigate within the frame rather than
 * opening the host's chart.
 *
 * What a host cannot compute for itself is the part above the list: the summary
 * tiles, the risk-tier census and the alert groups. That is the honest shape of
 * an embedded activity on a worklist page, so this route serves exactly it.
 *
 * ── What this deliberately is NOT ───────────────────────────────────────────
 *
 * - **Not a page.** No `PageHeader`: the host draws the section heading, the
 *   same reason `PanelShell` drops the patient banner when the host says it
 *   draws one. `check-page-template.mjs` enforces that only the LENSES own a
 *   page header, and this is not one.
 * - **Not a claim about where the data came from.** It reads through
 *   `useCaseloadSummary`, so under a SMART session the cohort is the one patient
 *   the token is bound to and the notice below says so. Embedded in the mock EHR
 *   with no launch, it renders the bundled demo registry — which is exactly what
 *   the host page's own warning states, because that is where the claim would be
 *   misread.
 * - **Not a second derivation.** Every number here comes from the same hook the
 *   caseload table's page uses. Two summaries that could disagree would be worse
 *   than one summary in one place.
 */
import { CohortScopeNotice } from '../components/CohortScopeNotice'
import { CohortUnreadNotice } from '../components/CohortUnreadNotice'
import { PopulationAlertsPanel } from '../components/PopulationAlertsPanel'
import { PopulationSummary } from '../components/PopulationSummary'
import { useCaseloadSummary } from '../hooks/useCaseloadSummary'
import '../css/PopulationView.css'
import { Notice } from '@spier/ui/Notice'

export function PopulationSummaryEmbed() {
  const { rows, tiles, census, alertGroups, scope, isLoading } = useCaseloadSummary()

  return (
    <div className="population-summary-embed">
      {/* ⚠️ Same rule the caseload follows: a session that cannot serve a
          cohort renders no cohort summary. This used to show the warning AND
          the tiles, so a chart launch framed a strip of zeros (audit §8.7). */}
      {scope !== 'registry' && <CohortScopeNotice scope={scope} />}

      {isLoading && rows.length === 0 && (
        <Notice tone="info">Reading the caseload from the connected server…</Notice>
      )}

      {scope === 'registry' && <CohortUnreadNotice patients={rows} />}

      {scope === 'registry' && (
        <div className="population-zones">
          <PopulationSummary tiles={tiles} census={census} total={rows.length} />
          {/* ⚠️ Still the PANEL here, where the caseload now carries a count
              that opens a page. A host framing an activity at the top of its
              own worklist has nowhere to send a reader, so this is the one
              place the inline list is still the right shape. */}
          <PopulationAlertsPanel groups={alertGroups} partial={rows.some(r => r.unread.length > 0)} />
        </div>
      )}
    </div>
  )
}
