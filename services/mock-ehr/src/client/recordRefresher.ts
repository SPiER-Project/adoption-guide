/**
 * Ask for something drawn from the record when, and only when, the record has changed.
 *
 * The returned function takes the record's version, as the write log reports it,
 * and is safe to call on every poll. `null` means the version could not be read:
 * the first call still asks, because a chart with no readable write log still
 * has a record, and later ones do nothing.
 *
 * A failed request is forgotten, so the next poll tries again. An answer that a
 * newer request has overtaken is dropped.
 */
export function recordRefresher<T>(
  load: () => Promise<T>,
  show: (answer: T) => void,
  fail: (error: unknown) => void,
): (version: string | null) => Promise<void> {
  let asked = false
  let askedFor: string | null = null
  let latest = 0
  return async (version) => {
    if (asked && (version === null || version === askedFor)) return
    asked = true
    askedFor = version
    const call = ++latest
    try {
      const answer = await load()
      if (call === latest) show(answer)
    } catch (error) {
      if (call !== latest) return
      asked = false
      fail(error)
    }
  }
}
