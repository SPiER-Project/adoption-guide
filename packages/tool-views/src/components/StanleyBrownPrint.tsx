import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Printer } from 'lucide-react'
import { stanleyBrownSheet, type SheetLine } from '@spier/core/lib/stanleyBrownSheet'
import { STANLEY_BROWN_ATTRIBUTION } from '@spier/core/lib/carePlanMappers/stanleyBrown'
import type { QuestionnaireResponseResource } from '@spier/core/types/fhir'
import { Button } from '@spier/ui/Button'
import '../css/StanleyBrownPrint.css'

function Line({ line }: { line: SheetLine }) {
  return (
    <li className={`sb-print__line sb-print__line--${line.layout}`}>
      <span className="sb-print__number">{line.number}.</span>
      {line.fields.map((field, i) => (
        <span key={i} className="sb-print__field">
          {field.label && <span className="sb-print__label">{field.label}</span>}
          <span className="sb-print__value">{field.value}</span>
        </span>
      ))}
    </li>
  )
}

/**
 * The plan as the authors' form prints it: their title, their six step bands
 * in their order, every numbered line with its label, and their notice at the
 * foot — blank lines where nothing was written, so an empty plan prints as the
 * paper form. The layout is the PDF's (form dated 05-02-2024), in its colours
 * (`--print-form-*`), because the point of this sheet is that it reads as the
 * Stanley-Brown Safety Plan and nothing else.
 *
 * ⚠️ **Mounted only while printing.** The sheet repeats the whole form's text,
 * and every surface has a word budget measured on arrival; a sheet hidden on
 * screen would still be counted and still be read by a screen reader. So it
 * goes into `document.body` for the length of one print and comes out on
 * `afterprint`. The print stylesheet hides everything else while it is there.
 *
 * ⚠️ **The authors' wordmark is NOT reproduced.** The PDF ends with the
 * "Stanley-Brown Safety Planning Intervention" mark; the notice above it is what
 * the authors require on every copy, and is printed word for word.
 */
export function StanleyBrownPrint({ response }: { response: QuestionnaireResponseResource | null }) {
  const [printing, setPrinting] = useState(false)

  useEffect(() => {
    if (!printing) return
    const done = () => setPrinting(false)
    window.addEventListener('afterprint', done)
    window.print()
    return () => window.removeEventListener('afterprint', done)
  }, [printing])

  return (
    <>
      <Button variant="secondary" size="sm" type="button" onClick={() => setPrinting(true)}>
        <Printer size={16} aria-hidden="true" /> Print
      </Button>
      {printing && createPortal(
        <div className="sb-print">
          <p className="sb-print__title">STANLEY - BROWN SAFETY PLAN</p>
          {stanleyBrownSheet(response).map(step => (
            <section key={step.heading} className="sb-print__step">
              <p className="sb-print__heading">{step.heading}</p>
              <ol className="sb-print__lines">
                {step.lines.map(line => <Line key={line.number} line={line} />)}
              </ol>
            </section>
          ))}
          <p className="sb-print__attribution">{STANLEY_BROWN_ATTRIBUTION}</p>
        </div>,
        document.body,
      )}
    </>
  )
}
