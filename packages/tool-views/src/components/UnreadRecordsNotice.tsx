/**
 * Which parts of the open chart the EHR would not hand over.
 *
 * ⚠️ **An empty list on these screens is a statement, and a refused read makes
 * it a false one.** Until 2026-12-22 "No open episode" and "This chart is empty"
 * were shown for records nobody had been able to open.
 *
 * Silent when the whole chart failed: `DataSourceErrorNotice` has already said so.
 */
import type { SliceKey } from '@spier/core/lib/dataSource/chartReads'
import { isChartUnread, unreadAmong, unreadWords } from '@spier/core/lib/unreadRecords'
import { Notice } from '@spier/ui/Notice'
import { usePatient } from '../context/PatientContext'

export function UnreadRecordsNotice({
  only,
}: {
  /** The records this screen is about. Omitted, any part of the chart. */
  only?: readonly SliceKey[]
}) {
  const { unread } = usePatient()
  const keys = unreadAmong(unread, only ?? unread)
  if (keys.length === 0 || isChartUnread(unread)) return null
  return (
    <Notice tone="warning" title="Part of this chart could not be read.">
      {unreadWords(keys)} did not load from the EHR. Some may be on file even though none are shown
      here, so check the EHR before relying on it.
    </Notice>
  )
}
