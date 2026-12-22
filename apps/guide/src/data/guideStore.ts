/**
 * Where the guide keeps what a visitor enters: page memory, and nowhere else.
 *
 * ⚠️ **Nothing typed into this app is saved, in the browser or on a server.** The
 * fillers take free text on a public site, so an entry could be about a real
 * person whatever the page says. It lasts while the page is open — moving
 * between tools keeps it — and a refresh or a closed tab discards it.
 */
import { LocalDataSource, resetLocalDemoData } from '@spier/app-shell/lib/dataSource/localDataSource'

/** The guide's one data source: unseeded, and never written to localStorage. */
export const guideDataSource = new LocalDataSource({}, { persist: false })

/** Written by earlier versions of the guide, beside the store's own keys. */
const EARLIER_KEYS = ['spier-ehr-rubric-v3', 'spier-active-patient-id']

/**
 * Remove what earlier versions of the guide saved in this browser. They kept
 * form entries and rubric scores with no expiry, and nothing reads them now.
 */
export function clearEarlierSavedEntries(): void {
  resetLocalDemoData()
  for (const key of EARLIER_KEYS) {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Storage unavailable, so there is nothing in it to remove.
    }
  }
}
