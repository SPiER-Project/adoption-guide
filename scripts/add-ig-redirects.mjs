/**
 * Write a redirect at the old address of every IG page that moved to the
 * Adoption Guide (`lib/ig-redirects.mjs`).
 *
 *   node scripts/add-ig-redirects.mjs dist/ig
 *
 * Like add-ig-notice.mjs, for the GitHub Pages build and for a COPY of the
 * rendered IG, never `ig/output`.
 *
 * It refuses to overwrite a page the IG still publishes: that is an entry for a
 * page that never left, and the redirect would hide it.
 */
import { existsSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { IG_REDIRECTS, redirectPage } from './lib/ig-redirects.mjs'

const target = process.argv[2] && resolve(process.argv[2])
if (!target || !statSync(target, { throwIfNoEntry: false })?.isDirectory()) {
  console.error('add-ig-redirects: usage: node scripts/add-ig-redirects.mjs <directory holding a copy of the rendered IG>')
  process.exit(1)
}
if (target === resolve(import.meta.dirname, '../ig/output')) {
  console.error('add-ig-redirects: refusing to edit ig/output, which is what the render cache holds. Copy it first.')
  process.exit(1)
}

for (const [page, to] of Object.entries(IG_REDIRECTS)) {
  const file = join(target, page)
  if (existsSync(file)) {
    console.error(`add-ig-redirects: the IG still publishes ${page}, so it cannot also redirect`)
    process.exit(1)
  }
  writeFileSync(file, redirectPage(to))
  console.log(`add-ig-redirects: ${page} → ${to.route}`)
}
