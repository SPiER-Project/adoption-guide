/**
 * How each caseload column renders, and which header control it carries
 * (issue #278). The view registry that references these keys is
 * `lib/caseloadViews.ts`; this file holds only the rendering half.
 *
 * Declares and exports no components on purpose: the cell bodies are plain
 * functions returning JSX, so this stays a data module rather than a
 * fast-refresh boundary.
 */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { stageTitleById } from '@spier/core/data/catalog'
import { ageOf } from '../lib/populationFilters'
import { RISK_LABEL } from '../lib/populationSummary'
import { riskTitle } from '@spier/app-shell/lib/riskLabel'
import { RiskPill } from '@spier/tool-views/components/RiskPill'
import { reassessmentStatusLabel } from '@spier/core/lib/reassessment'
import { caringContactStatusLabel } from '@spier/core/lib/caringContactSchedule'
import { formatDaysAgo, isoDay } from '@spier/tool-views/lib/dates'
import type { FilterKey, SortCol } from '../lib/caseloadViews'
import type { SliceKey } from '@spier/core/lib/dataSource/chartReads'
import { isChartUnread } from '@spier/core/lib/unreadRecords'
import type { DerivedRegistryRow } from '@spier/core/lib/registry'

export interface CaseloadColumn {
  header: string
  /** Sortable via a header button when set. */
  sortCol?: SortCol
  /** Filter menu mounted in this column's header when set. */
  filter?: FilterKey
  /**
   * When true the filter replaces the header label rather than sitting beside
   * it — the label lives on the filter trigger. Columns that are both sortable
   * and filterable show both controls instead.
   */
  filterIsLabel?: boolean
  className?: string
  render: (row: DerivedRegistryRow) => ReactNode
}

// A plain render function rather than a component, like `followUpBody` below:
// this module exports data (COLUMNS), and a file that both declares components
// and exports non-components is not a valid fast-refresh boundary.
function patientBody(row: DerivedRegistryRow): ReactNode {
  const age = ageOf(row.dob)
  return (
    <>
      {/* Real link: keyboard-focusable and activatable, and announced to screen
          readers. The whole-row onClick is a mouse-only convenience;
          stopPropagation avoids a double navigate when the link is clicked. The
          FHIRcast broadcast happens on activation in PatientContext, so both
          paths publish without an explicit call here. */}
      <Link
        to={`/patient/record/${row.id}`}
        className="caseload-patient-link"
        onClick={e => e.stopPropagation()}
      >
        <span className="caseload-patient-name">{row.displayName}</span>
      </Link>
      {/* Age replaces the raw DOB now that an age filter exists — it is what the
          filter selects on, and a reader cannot check a band against a birth
          year at a glance. DOB stays visible when it will not parse, because
          then it is the thing that needs fixing. */}
      <div className="caseload-patient-meta">
        MRN {row.mrn} &middot; {age === null ? `DOB ${row.dob}` : `${age}y`}
      </div>
    </>
  )
}

/** For a cell that would otherwise say "none" about a record nobody could open. */
const NOT_READ = 'Could not be read'

function isUnread(row: DerivedRegistryRow, ...keys: SliceKey[]): boolean {
  return keys.some(key => row.unread.includes(key))
}

function followUpBody(row: DerivedRegistryRow): ReactNode {
  if (row.nextAppointment) {
    return (
      <>
        <div className="caseload-activity-label">
          Next visit {isoDay(row.nextAppointment.date)}
        </div>
        <div className="caseload-activity-date">
          {row.nextAppointment.provider ?? 'Provider not recorded'}
        </div>
      </>
    )
  }
  if (isUnread(row, 'appointments')) {
    return <div className="caseload-activity-label">Visits: {NOT_READ.toLowerCase()}</div>
  }
  return (
    <div className="caseload-activity-label">
      {row.awaitingNoShowFollowUp ? 'No-show: outreach due' : 'No visit booked'}
    </div>
  )
}

/**
 * Every column any view can use. Keys are referenced by `CASELOAD_VIEWS` as
 * strings, so an unused column is dead weight the type system will not flag —
 * keep the two lists in step by hand.
 */
export const COLUMNS: Record<string, CaseloadColumn> = {
  patient: {
    header: 'Patient',
    sortCol: 'patient',
    filter: 'age',
    render: row => patientBody(row),
  },
  stage: {
    header: 'Current Stage',
    filter: 'stage',
    filterIsLabel: true,
    render: row => (
      <span className="caseload-stage">
        {isChartUnread(row.unread)
          ? NOT_READ
          : row.currentStage
            ? stageTitleById(row.currentStage)
            : 'Pathway complete'}
      </span>
    ),
  },
  risk: {
    header: 'Risk',
    sortCol: 'risk',
    filter: 'risk',
    className: 'caseload-table-risk-col',
    // ⚠️ `title` carries the one level whose word does not explain itself.
    // `Unknown` on a caseload row means "no suicide-risk screening on file",
    // not "we lost the number" — `riskTitle` is where that sentence already
    // lives, shared with the identity strip so the two cannot word it
    // differently.
    render: row => (
      <RiskPill
        level={row.currentRiskLevel}
        label={RISK_LABEL[row.currentRiskLevel]}
        title={riskTitle(row.currentRiskLevel, row.unread)}
      />
    ),
  },
  // Stage-7 work queue (TL-037) and the Stage-6 follow-up rollup (TL-034/035)
  // share one column: neither ever drove a row's height, and merging them buys
  // the width that the patient name and the recommendation need to stop
  // wrapping. Overdue is computed per render, never stored.
  workFollowUp: {
    header: 'Work & Follow-Up',
    render: row => (
      <>
        <div className="caseload-cell-group">
          {row.episodeOpen ? (
            <>
              <div className="caseload-activity-label">
                {isUnread(row, 'tasks')
                  ? 'Episode open · tasks could not be read'
                  : row.openTaskCount === 0
                  ? 'Episode open · no open tasks'
                  : `${row.openTaskCount} open task${row.openTaskCount === 1 ? '' : 's'}`}
                {row.overdueTaskCount > 0 ? ` · ${row.overdueTaskCount} overdue` : ''}
              </div>
              <div className="caseload-activity-date">
                {row.nextTaskDue
                  ? `Next due ${isoDay(row.nextTaskDue)}`
                  : isUnread(row, 'tasks')
                    ? null
                    : 'No due dates set'}
              </div>
            </>
          ) : (
            <div className="caseload-activity-label">
              {isUnread(row, 'episodes') ? `Episode: ${NOT_READ.toLowerCase()}` : 'No open episode'}
            </div>
          )}
        </div>
        <div className="caseload-cell-group">{followUpBody(row)}</div>
      </>
    ),
  },
  nextVisit: {
    header: 'Next Visit',
    sortCol: 'nextVisit',
    render: row => <div className="caseload-cell-group">{followUpBody(row)}</div>,
  },
  outreach: {
    header: 'Outreach',
    render: row => (
      <>
        <div className="caseload-activity-label">
          {row.unreachedStreak > 0
            ? `${row.unreachedStreak} unreached attempt${row.unreachedStreak === 1 ? '' : 's'}`
            : isUnread(row, 'communications')
              ? NOT_READ
              : 'No failed attempts'}
        </div>
        <div className="caseload-activity-date">
          {row.noShowCount > 0
            ? `${row.noShowCount} no-show${row.noShowCount === 1 ? '' : 's'}`
            : isUnread(row, 'appointments')
              ? 'Visits could not be read'
              : 'No no-shows'}
        </div>
      </>
    ),
  },
  referrals: {
    header: 'Referrals',
    render: row => (
      <div className="caseload-activity-label">
        {row.openReferralCount > 0 ? `${row.openReferralCount} open` : isUnread(row, 'serviceRequests') ? NOT_READ : 'None open'}
      </div>
    ),
  },
  lastAssessment: {
    header: 'Last Assessment',
    render: row => (
      <>
        <div className="caseload-activity-label">
          {row.lastAssessment ? isoDay(row.lastAssessment) : isChartUnread(row.unread) ? NOT_READ : 'None on record'}
        </div>
        <div className="caseload-activity-date">
          {row.reassessment.kind === 'no-cadence'
            ? '—'
            : `Every ${row.reassessment.intervalDays} days`}
        </div>
      </>
    ),
  },
  nextReassessment: {
    header: 'Next Due',
    sortCol: 'nextDue',
    render: row =>
      row.reassessment.kind === 'scheduled' ? (
        <>
          <div className="caseload-activity-label">{row.reassessment.dueDate}</div>
          <div className="caseload-activity-date">
            {row.reassessment.intervalDays}-day cadence
          </div>
        </>
      ) : (
        <div className="caseload-activity-label">—</div>
      ),
  },
  reassessmentStatus: {
    header: 'Status',
    render: row => {
      const r = row.reassessment
      // The pill is the triage cue; the tone comes from how late it is, not from
      // the tier — an overdue low-risk reassessment is still overdue.
      const tone =
        r.kind !== 'scheduled'
          ? 'none'
          : r.status === 'overdue'
            ? 'overdue'
            : r.status === 'due-today'
              ? 'due-today'
              : r.status === 'due-soon'
                ? 'due-soon'
                : 'ok'
      return (
        <span className={`due-pill due-pill--${tone}`}>
          {reassessmentStatusLabel(r)}
        </span>
      )
    },
  },
  // The post-transition series (TL-010), from the row's one pathway evaluation
  // — the same answer the chart's card gives. Tone as the reassessment
  // column's: how close the next contact is, never the tier.
  caringContacts: {
    header: 'Caring Contacts',
    render: row => {
      const c = row.caringContacts
      const tone =
        c.kind !== 'scheduled'
          ? 'none'
          : c.status === 'due-today'
            ? 'due-today'
            : c.status === 'due-soon'
              ? 'due-soon'
              : 'ok'
      return (
        <>
          <span className={`due-pill due-pill--${tone}`}>
            {c.kind === 'no-transition' && isUnread(row, 'communications', 'documentReferences')
              ? NOT_READ
              : caringContactStatusLabel(c)}
          </span>
          {c.kind !== 'no-transition' && (
            <div className="caseload-activity-date">Since transition {isoDay(c.transitionDate)}</div>
          )}
        </>
      )
    },
  },
  activity: {
    header: 'Last Activity',
    sortCol: 'activity',
    render: row =>
      row.lastActivity ? (
        <>
          <div className="caseload-activity-label">{row.lastActivity.label}</div>
          <div className="caseload-activity-date">{formatDaysAgo(row.lastActivity.date)}</div>
        </>
      ) : (
        <div className="caseload-activity-label">
          {isChartUnread(row.unread) ? NOT_READ : 'No activity yet'}
        </div>
      ),
  },
  next: {
    header: 'Recommended Next Step',
    className: 'caseload-table-next-col',
    render: row => {
      // ⚠️ The curated line when there is one, and otherwise the step the
      // PUBLISHED PATHWAY owes this record — the same expression the patient's
      // own chart leads with, so a row here and that chart cannot recommend
      // different things. It used to fall back to the patient's active STAGE,
      // which is a different question with a different answer.
      //
      // `recommendedNextStep` is hand-written in the demo's next-steps.json and is therefore
      // absent from any cohort read over real FHIR Patients (#401), which is
      // what made this fallback necessary rather than merely tidy.
      const next = row.recommendedNextStep ?? row.nextStep
      if (!next) {
        // No curated line and nothing the pathway is waiting on. Saying so beats
        // an empty cell, which reads as missing data.
        return (
          <>
            <div className="caseload-next-label">
              {isChartUnread(row.unread) ? NOT_READ : 'Nothing is due'}
            </div>
            {row.nextStepCaution && <div className="caseload-activity-date">{row.nextStepCaution}</div>}
          </>
        )
      }
      return (
        <>
          <div className="caseload-next-label">{next.label}</div>
          {/* Clamped to three lines to keep rows scannable — a worklist row is a
              triage cue, not the whole story. `title` keeps the full rationale
              reachable on hover, and the patient's chart carries it in full. */}
          <div className="caseload-next-rationale" title={next.rationale}>
            {next.rationale}
          </div>
          {next === row.nextStep && row.nextStepCaution && (
            <div className="caseload-activity-date">{row.nextStepCaution}</div>
          )}
        </>
      )
    },
  },
}
