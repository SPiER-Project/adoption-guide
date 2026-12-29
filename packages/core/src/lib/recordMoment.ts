/**
 * When a record says something happened, including how precisely it says it.
 *
 * FHIR lets a dateTime stop at the day (or the month, or the year). Read as an
 * instant, `2026-07-10` is midnight, which places it before everything else
 * recorded that day: a time nobody wrote. The quality measures compare moments
 * through here so that an unknown time stays unknown.
 *
 * Two rules, and the measure CQL states the same two:
 *
 *  - A PERIOD's bounds are whole days. FHIR R4 defines this for Period: one
 *    from 2011-05-23 to 2011-05-27 runs from the start of the 23rd to the end
 *    of the 27th. See `periodSpan`.
 *  - An EVENT with no time could have happened at any time that day. It is
 *    before, after or inside something only when every one of those times is.
 *    Two events dated to the same precision are compared as dates.
 *
 * A day is a day in the time zone the code runs in, which is what CQL does with
 * a DateTime that carries no offset, and what the recorders' date inputs mean.
 *
 * React-free and DOM-free (`npm run check:core-boundary`).
 */

const DAY_MS = 24 * 60 * 60 * 1000
const DATE_ONLY = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/

/** A stretch of time, both ends included, as epoch milliseconds. */
export interface Span {
  first: number
  last: number
}

/** An event's date: the earliest and latest instants it could mean. */
export interface RecordMoment extends Span {
  /** As the record spells it. */
  value: string
  hasTime: boolean
}

/** Undefined when the value is absent or is not a date. */
export function momentOf(value: string | undefined): RecordMoment | undefined {
  if (!value || Number.isNaN(Date.parse(value))) return undefined
  const parts = DATE_ONLY.exec(value)
  if (!parts) {
    const at = Date.parse(value)
    return { value, hasTime: true, first: at, last: at }
  }
  const year = Number(parts[1])
  const month = parts[2] ? Number(parts[2]) - 1 : undefined
  const day = parts[3] ? Number(parts[3]) : undefined
  // The date one unit later, in the unit the value stops at.
  const next = month === undefined
    ? new Date(year + 1, 0, 1)
    : day === undefined
      ? new Date(year, month + 1, 1)
      : new Date(year, month, day + 1)
  return {
    value,
    hasTime: false,
    first: new Date(year, month ?? 0, day ?? 1).getTime(),
    last: next.getTime() - 1,
  }
}

/** A Period as the time it covers. A missing bound is open. */
export function periodSpan(period: { start?: string; end?: string } | undefined): Span {
  return {
    first: momentOf(period?.start)?.first ?? -Infinity,
    last: momentOf(period?.end)?.last ?? Infinity,
  }
}

/** True when the event fell inside the span whatever time of day it happened. */
export function isInside(moment: Span | undefined, span: Span): boolean {
  return !!moment && moment.first >= span.first && moment.last <= span.last
}

export function overlaps(a: Span, b: Span): boolean {
  return a.first <= b.last && a.last >= b.first
}

/** True only when `a` is certainly earlier than `b`. */
export function isBefore(a: RecordMoment, b: RecordMoment): boolean {
  return a.last < b.first
}

/** The same date to the same precision: `2026-07-10` twice, or one instant twice. */
function isSame(a: RecordMoment, b: RecordMoment): boolean {
  return a.first === b.first && a.last === b.last
}

/** `windowMs` later. A date with no time stays one. */
function laterBy(moment: RecordMoment, windowMs: number): Span | undefined {
  if (moment.hasTime) return { first: moment.first + windowMs, last: moment.last + windowMs }
  if (moment.value.length < 10) return undefined
  // Calendar days, not 24-hour blocks: a clock change must not move the date.
  const shift = (at: number) => {
    const d = new Date(at)
    d.setDate(d.getDate() + Math.floor(windowMs / DAY_MS))
    return d.getTime()
  }
  return { first: shift(moment.first), last: shift(moment.last) }
}

/** True when `moment` is certainly at or after `from`, and no more than `windowMs` later. */
export function isWithin(moment: RecordMoment | undefined, from: RecordMoment, windowMs: number): boolean {
  if (!moment) return false
  const end = laterBy(from, windowMs)
  if (!end) return false
  const started = isSame(from, moment) || isBefore(from, moment)
  const inTime = moment.last < end.first || (moment.first === end.first && moment.last === end.last)
  return started && inTime
}

/**
 * The most recent of several. Of two on one day the timed one is chosen, so the
 * answer does not depend on the order they are listed in.
 */
export function latestMoment(moments: RecordMoment[]): RecordMoment | undefined {
  return moments.slice().sort((a, b) => a.first - b.first || a.last - b.last).at(-1)
}

/**
 * Days from one moment to a later one. Elapsed time when both carry a time;
 * otherwise the hours are unknown and the dates are counted.
 */
export function daysBetween(from: RecordMoment, to: RecordMoment): number {
  if (from.hasTime && to.hasTime) return (to.first - from.first) / DAY_MS
  const calendarDay = (at: number) => {
    const d = new Date(at)
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS
  }
  return calendarDay(to.last) - calendarDay(from.first)
}
