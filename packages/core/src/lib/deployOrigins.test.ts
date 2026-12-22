import { describe, expect, it } from 'vitest'
import { DEPLOY_ORIGINS } from './deployOrigins'

describe('deploy-origins.json — the one place a hosted origin is typed', () => {
  it('names the four hosts, each an https origin with no trailing slash', () => {
    expect(Object.keys(DEPLOY_ORIGINS).sort()).toEqual(['cds', 'clinical', 'guide', 'mockEhr'])
    for (const [key, value] of Object.entries(DEPLOY_ORIGINS)) {
      const url = new URL(value)
      expect(url.protocol, key).toBe('https:')
      expect(value.endsWith('/'), `${key} must not end in a slash — consumers append their own path`).toBe(false)
      expect(url.search + url.hash, key).toBe('')
    }
  })

  it('keeps every value a bare origin, with no path', () => {
    for (const [key, value] of Object.entries(DEPLOY_ORIGINS)) {
      expect(new URL(value).pathname, key).toBe('/')
    }
  })

  it('gives every host a distinct origin', () => {
    const origins = Object.values(DEPLOY_ORIGINS).map(v => new URL(v).origin)
    expect(new Set(origins).size).toBe(origins.length)
  })
})
