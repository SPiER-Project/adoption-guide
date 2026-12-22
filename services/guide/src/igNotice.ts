/**
 * The under-development notice on the rendered IG, written into each page as
 * this Worker serves it. The markup and the insertion are core's
 * (`packages/core/src/lib/igNotice.ts`), shared with the GitHub Pages build.
 *
 * Imported relatively, for the reason `deploy-origins.json` is: this Worker has
 * no `@spier/core` alias.
 */
import { insertIgNotice } from '../../../packages/core/src/lib/igNotice'

/**
 * Return `response` with the notice inserted after `<body …>` when it is an
 * HTML page; anything else (CSS, JSON, a zip, a redirect) comes back untouched.
 */
export async function withIgNotice(response: Response): Promise<Response> {
  const type = response.headers.get('content-type') ?? ''
  if (!response.ok || !type.includes('text/html')) return response

  const html = await response.text()
  const noticed = insertIgNotice(html)
  const out = new Response(noticed, response)
  // The length changed; let the runtime recompute it rather than ship a stale one.
  if (noticed !== html) out.headers.delete('content-length')
  return out
}
