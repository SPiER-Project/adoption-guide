/**
 * Write the under-development notice into every page of a rendered IG.
 *
 *   node scripts/add-ig-notice.mjs dist/ig
 *
 * For the GitHub Pages build: Pages serves files and runs nothing, so the notice
 * the guide Worker adds per response has to be in the files there.
 *
 * ⚠️ **Point it at a COPY, never at `ig/output`.** That directory is what the
 * render cache holds and what the Worker's job restores; it stays the
 * publisher's own output.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { loadCore } from './lib/load-core.mjs'

const root = resolve(import.meta.dirname, '..')
const target = process.argv[2] && resolve(process.argv[2])
if (!target || !statSync(target, { throwIfNoEntry: false })?.isDirectory()) {
  console.error('add-ig-notice: usage: node scripts/add-ig-notice.mjs <directory holding a copy of the rendered IG>')
  process.exit(1)
}
if (target === join(root, 'ig/output')) {
  console.error('add-ig-notice: refusing to edit ig/output, which is what the render cache holds. Copy it first.')
  process.exit(1)
}

const [{ insertIgNotice, IG_NOTICE_HTML }] = await loadCore(['@spier/core/lib/igNotice'])

const pages = readdirSync(target, { recursive: true })
  .map(f => join(target, f))
  .filter(f => f.endsWith('.html') && statSync(f).isFile())

let carrying = 0
for (const file of pages) {
  const html = readFileSync(file, 'utf8')
  const noticed = insertIgNotice(html)
  if (noticed !== html) writeFileSync(file, noticed)
  if (noticed.includes(IG_NOTICE_HTML)) carrying++
}

// The front page is the one a reader lands on; a run that missed it missed the point.
const index = join(target, 'index.html')
if (!pages.includes(index) || !readFileSync(index, 'utf8').includes(IG_NOTICE_HTML)) {
  console.error(`add-ig-notice: ${target}/index.html does not carry the notice (${pages.length} pages read)`)
  process.exit(1)
}
console.log(`add-ig-notice: ${carrying} of ${pages.length} pages carry the notice`)
