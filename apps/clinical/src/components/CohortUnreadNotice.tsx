import type { SliceKey } from '@spier/core/lib/dataSource/chartReads'
import { isChartUnread, unreadWords } from '@spier/core/lib/unreadRecords'
import { Notice } from '@spier/ui/Notice'

/**
 * What the EHR would not hand over, across the caseload.
 *
 * ⚠️ **Every number on these pages counts absences.** A safety plan that was
 * refused and one that was never made score the same, so a page of alerts or
 * measures over a partial read has to say so above the first of them.
 */
export function CohortUnreadNotice({
  patients,
}: {
  /** One entry per patient: a caseload row, or the slice itself. */
  patients: ReadonlyArray<{ unread?: readonly SliceKey[] }>
}) {
  const unopened = patients.filter(p => isChartUnread(p.unread)).length
  const partial = patients.filter(p => !isChartUnread(p.unread)).flatMap(p => p.unread ?? [])
  if (unopened === 0 && partial.length === 0) return null
  return (
    <Notice tone="warning" title="Some records could not be read.">
      {unopened > 0 && (
        <>
          {unopened} of {patients.length} charts did not load from the EHR.{' '}
        </>
      )}
      {partial.length > 0 && <>{unreadWords(partial)} did not load for some or all patients. </>}
      Counts here may be wrong, and something shown as missing may already be on file.
    </Notice>
  )
}
