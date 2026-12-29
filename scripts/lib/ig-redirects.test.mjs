import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GUIDE_SECTIONS } from '../../apps/guide/src/data/guideSections'
import { IG_REDIRECTS, redirectPage } from './ig-redirects.mjs'

const pages = resolve(import.meta.dirname, '../../ig/input/pagecontent')
const declared = GUIDE_SECTIONS.flatMap(s => [s.path, ...(s.subsections ?? []).map(x => x.path)]).map(p => `/guide/${p}`)

describe('an IG page that moved to the guide', () => {
  it.each(Object.entries(IG_REDIRECTS))('%s has left the IG and lands on a real guide page', (page, to) => {
    expect(existsSync(join(pages, page.replace(/\.html$/, '.md')))).toBe(false)
    expect(declared).toContain(to.route)
    const html = redirectPage(to)
    // `/ig/<page>` and the hash router: up one level, then the route.
    expect(new URL(/url=([^"]+)"/.exec(html)[1], `https://example.org/base/ig/${page}`).href)
      .toBe(`https://example.org/base/#${to.route}`)
  })
})

describe('the IG’s links into the guide', () => {
  // No link checker reads these: the publisher sees an external URL, and a hash
  // route that does not exist answers 200 and shows the front door.
  const links = readdirSync(pages).filter(f => f.endsWith('.md')).flatMap(f =>
    [...readFileSync(join(pages, f), 'utf8').matchAll(/guide\.thespierproject\.org\/#(\/[^\s)#]*)/g)].map(m => [f, m[1]]))

  it('finds some', () => expect(links.length).toBeGreaterThan(1))
  it.each(links)('%s links %s, a real guide page', (_file, route) => {
    expect(declared).toContain(route)
  })
})
