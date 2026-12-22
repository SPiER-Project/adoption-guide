/**
 * The old address redirects, and does nothing else.
 *
 * ⚠️ The target host is typed here, not imported: a test that builds its
 * expectation from `deploy-origins.json` would pass with the Worker redirecting
 * to itself, which is what happens if that file ever names the old host again.
 */
import { describe, expect, it } from 'vitest'
import worker from './index'

const OLD = 'https://spier-adoption-guide.spier-project.workers.dev'
const NEW = 'https://guide.thespierproject.org'

const locationFor = (path: string) => {
  const res = worker.fetch(new Request(`${OLD}${path}`))
  expect(res.status, path).toBe(301)
  return res.headers.get('location')
}

describe('the guide\'s old address', () => {
  it('sends every path to the same path on the project domain', () => {
    for (const path of ['/', '/ig/', '/ig/StructureDefinition-spier-phq9.html', '/ig/full-ig.zip', '/anything/else']) {
      expect(locationFor(path)).toBe(`${NEW}${path}`)
    }
  })

  it('carries the query string, which is where a SMART launch travels', () => {
    expect(locationFor('/?iss=https%3A%2F%2Fehr.test%2Ffhir&launch=abc'))
      .toBe(`${NEW}/?iss=https%3A%2F%2Fehr.test%2Ffhir&launch=abc`)
  })

  it('cannot be made to redirect to another host', () => {
    for (const path of ['//evil.test/', '/@evil.test/', '/\\evil.test/']) {
      expect(new URL(locationFor(path)!).origin, path).toBe(NEW)
    }
  })

  it('answers no CDS Hooks route of its own', () => {
    expect(locationFor('/cds-services')).toBe(`${NEW}/cds-services`)
  })
})
