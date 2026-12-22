import { describe, it, expect } from 'vitest'
import { IG_NOTICE_HTML, insertIgNotice } from './igNotice'

describe('insertIgNotice', () => {
  it('puts the notice first in the body, whatever attributes the tag carries', () => {
    expect(insertIgNotice('<html><body class="ig" onload="x()"><h1>A</h1></body></html>'))
      .toBe(`<html><body class="ig" onload="x()">${IG_NOTICE_HTML}<h1>A</h1></body></html>`)
  })

  it('leaves a page with no body tag alone', () => {
    expect(insertIgNotice('<h1>fragment</h1>')).toBe('<h1>fragment</h1>')
  })

  it('does not add a second notice', () => {
    const once = insertIgNotice('<body><p>A</p></body>')
    expect(insertIgNotice(once)).toBe(once)
  })
})
