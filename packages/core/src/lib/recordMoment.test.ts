import { describe, expect, it } from 'vitest'
import { daysBetween, isBefore, isInside, isWithin, latestMoment, momentOf, overlaps, periodSpan } from './recordMoment'

const m = (value: string) => momentOf(value)!
const HOUR = 60 * 60 * 1000

describe('momentOf', () => {
  it('reads a timed value as one instant', () => {
    expect(m('2026-07-10T12:00:00Z')).toMatchObject({ hasTime: true, first: Date.UTC(2026, 6, 10, 12), last: Date.UTC(2026, 6, 10, 12) })
  })
  it.each([
    ['2026-07-10', new Date(2026, 6, 10), new Date(2026, 6, 11)],
    ['2026-12', new Date(2026, 11, 1), new Date(2027, 0, 1)],
    ['2026', new Date(2026, 0, 1), new Date(2027, 0, 1)],
  ])('reads %s as every instant it could mean', (value, first, next) => {
    expect(m(value)).toMatchObject({ hasTime: false, first: first.getTime(), last: next.getTime() - 1 })
  })
  it('has nothing to say about a value that is no date', () => {
    expect(momentOf(undefined)).toBeUndefined()
    expect(momentOf('soon')).toBeUndefined()
    expect(momentOf('2026-13-40')).toBeUndefined()
  })
})

describe('a period covers its whole days', () => {
  const stay = periodSpan({ start: '2026-07-10', end: '2026-07-12' })
  const local = (day: number, hour: number) => momentOf(new Date(2026, 6, day, hour).toISOString())
  it('from the start of the first to the end of the last', () => {
    expect(isInside(local(10, 0), stay)).toBe(true)
    expect(isInside(local(12, 23), stay)).toBe(true)
    expect(isInside(local(13, 0), stay)).toBe(false)
    expect(isInside(local(9, 23), stay)).toBe(false)
  })
  it('and is open where a bound is missing', () => {
    expect(isInside(local(20, 9), periodSpan({ start: '2026-07-10' }))).toBe(true)
    expect(overlaps(periodSpan({ start: '2026-07-12' }), stay)).toBe(true)
    expect(overlaps(periodSpan({ start: '2026-07-13' }), stay)).toBe(false)
  })
  it('holds no event without a date', () => {
    expect(isInside(undefined, periodSpan(undefined))).toBe(false)
  })
})

describe('an event with no time', () => {
  const noon = m(new Date(2026, 6, 10, 12).toISOString())
  it('is neither before nor after a timed one that day', () => {
    expect(isBefore(m('2026-07-10'), noon)).toBe(false)
    expect(isBefore(noon, m('2026-07-10'))).toBe(false)
    expect(isBefore(m('2026-07-09'), noon)).toBe(true)
  })
  it('is in a window only when any time that day would be', () => {
    expect(isWithin(m('2026-07-10'), noon, 48 * HOUR)).toBe(false)
    expect(isWithin(m('2026-07-11'), noon, 48 * HOUR)).toBe(true)
    expect(isWithin(m('2026-07-12'), noon, 48 * HOUR)).toBe(false)
  })
  it('is compared with another such event as a date', () => {
    expect(isWithin(m('2026-07-10'), m('2026-07-10'), 24 * HOUR)).toBe(true)
    expect(isWithin(m('2026-07-11'), m('2026-07-10'), 24 * HOUR)).toBe(true)
    expect(isWithin(m('2026-07-12'), m('2026-07-10'), 24 * HOUR)).toBe(false)
  })
  it('starts no window when even its day is unknown', () => {
    expect(isWithin(m('2026-07-11T12:00:00Z'), m('2026-07'), 24 * HOUR)).toBe(false)
  })
  it('gives way to a timed one that day, in either order', () => {
    expect(latestMoment([m('2026-07-10'), noon])).toBe(noon)
    expect(latestMoment([noon, m('2026-07-10')])).toBe(noon)
  })
  it('counts days by date, across a clock change too', () => {
    expect(daysBetween(noon, m('2026-07-17'))).toBe(7)
    expect(daysBetween(m('2026-10-30'), m('2026-11-06'))).toBe(7)
    expect(isWithin(m('2026-11-06'), m('2026-10-30'), 7 * 24 * HOUR)).toBe(true)
    expect(daysBetween(noon, m(new Date(2026, 6, 17, 13).toISOString()))).toBeCloseTo(7 + 1 / 24)
  })
})
