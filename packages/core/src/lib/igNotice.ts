/**
 * The under-development notice as it appears on a page of the rendered IG.
 *
 * ⚠️ **Written into the finished HTML, and not in the IG's template, because the
 * IG has no slot for it.** The render uses `fhir.base.template` unmodified, and
 * forking a template to add one strip is a maintenance cost the notice is not
 * worth — it is temporary.
 *
 * Two hosts serve that render and both insert it with this function: the guide
 * Worker as it serves each page (`services/guide/src/igNotice.ts`), and the
 * GitHub Pages build before it uploads (`scripts/add-ig-notice.mjs`), because
 * Pages serves files and runs nothing.
 *
 * Inline styles, because the IG's stylesheet knows no SPiER token. The colours
 * are `--status-warning-*` from `packages/ui/src/foundation.css`, restated.
 */
// Relative, not `@spier/core/…`: the guide Worker imports this file and has no
// such alias.
import { DEVELOPMENT_NOTICE } from './developmentNotice'

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export const IG_NOTICE_HTML =
  '<div role="note" style="background:#f8eed8;color:#72500a;border-bottom:1px solid #e6cf98;' +
  'padding:4px 24px;text-align:center;font:13px/1.4 system-ui,sans-serif">' +
  `<strong>${escapeHtml(DEVELOPMENT_NOTICE.title)}</strong> ${escapeHtml(DEVELOPMENT_NOTICE.body)}` +
  '</div>'

/**
 * `html` with the notice inserted after `<body …>`. A page with no `<body>` tag
 * comes back as-is rather than guessed at, and so does one that already carries
 * the notice.
 */
export function insertIgNotice(html: string): string {
  const body = /<body\b[^>]*>/i.exec(html)
  if (!body || html.includes(IG_NOTICE_HTML)) return html
  const at = body.index + body[0].length
  return html.slice(0, at) + IG_NOTICE_HTML + html.slice(at)
}
