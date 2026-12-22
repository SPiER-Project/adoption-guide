/**
 * The prefetch this host attaches to a CDS Hooks invocation: the queries SPiER's
 * service publishes, answered by this server's own FHIR search.
 *
 * ⚠️ **The same search, over the same merged view of fixtures and writes, that
 * the panel reads the chart through.** This file used to keep its own idea of
 * the record (completed forms, sorted here), and the card on the chart page
 * could then disagree with the panel beside it.
 *
 * ⚠️ **A searchset Bundle per key, empty ones included.** "This patient has
 * none" and "this host did not look" are different statements, and the service
 * refuses the second.
 */
import { PATIENT_VIEW_PREFETCH } from '@spier/core/lib/cdsHooks/patientViewPrefetch'
import type { MockResource } from './fixtures'
import { searchset } from './fhirResponses'
import { applySearch, parseSearch } from './search'

export type PrefetchBundle = ReturnType<typeof searchset>

/** Every query the service asks for, answered for one patient. */
export function patientViewPrefetch(
  patientId: string,
  resources: MockResource[],
  fhirBase: string,
): Record<string, PrefetchBundle> {
  return Object.fromEntries(
    Object.entries(PATIENT_VIEW_PREFETCH).flatMap(([key, template]) => {
      const [type, query] = template.replace('{{context.patientId}}', encodeURIComponent(patientId)).split('?')
      const parsed = parseSearch(new URLSearchParams(query), { type })
      // The spec's instruction for a query a client cannot run: leave the key out.
      if (!parsed.ok) return []
      return [[key, searchset(applySearch(resources, type, parsed.query), fhirBase)] as const]
    }),
  )
}
