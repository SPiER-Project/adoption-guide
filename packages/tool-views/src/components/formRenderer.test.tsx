/**
 * @vitest-environment jsdom
 *
 * The REAL form renderer, with the REAL theme and the real fhirpath, computes a
 * total and submits.
 *
 * ── The defect this exists for ──────────────────────────────────────────────
 *
 * fhirpath 4.9 renamed the field a host passes it on each resource node
 * (`__path__.model` → `__path__.ctx`), and `@formbox/renderer` 0.2.1 and 0.4.1
 * still sent the old one. When the root install moved fhirpath from 4.8.5 to
 * 4.11.0 (2026-11-24), every FHIRPath expression the renderer evaluated failed
 * with a console WARNING and an empty result: the PHQ-9 and SBQ-R totals were
 * never computed, and Submit did nothing at all, on the deployed guide. Every
 * gate and all 1,912 tests stayed green, because every test that touches a
 * filler mocks the renderer (`QuestionnaireView.test.tsx`, `ToolPage.test.tsx`)
 * — nothing ran a Questionnaire's expressions through the library that runs
 * them in the browser. Found in the browser, 2026-12-01; renderer 0.4.3 sends
 * the new field.
 *
 * The same test catches the second trap of that upgrade: `@formbox/hs-theme`
 * and `@formbox/renderer` must resolve ONE `@formbox/theme`. hs-theme 0.5.0
 * against renderer 0.4.3 crashed the whole page with "StringsContext.Provider
 * is required", because each carried its own copy and the context did not
 * cross between them. hs-theme is held on 0.4 and handed the renderer's copy by
 * an npm override — the reason is in package.json's `//overrides`.
 *
 * ── What it deliberately does not do ────────────────────────────────────────
 *
 * It does not click through comboboxes. The answers arrive as the renderer's
 * own `defaultQuestionnaireResponse`, built by `nativeQr` from the real
 * Questionnaire JSON (#327: a hand-written response proves the shape it wrote),
 * and the one interaction is Submit. What is under test is the expression
 * engine and the submit path, not the widgets.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react'
import Renderer from '@formbox/renderer'
import type { RendererProperties } from '@formbox/renderer'
import { theme } from '@formbox/hs-theme'
import { QUESTIONNAIRE_BY_URL } from '@spier/core/data/questionnaires'
import { QUESTIONNAIRE_URLS } from '@spier/fhir-artifacts/generated/questionnaire-urls.generated'
import { nativeQr, type NativeAnswer } from '@spier/core/lib/observationMappers/__fixtures__/nativeQr'

type Q = RendererProperties<'r4'>['questionnaire']
type QR = NonNullable<RendererProperties<'r4'>['defaultQuestionnaireResponse']>

interface Item {
  linkId?: string
  answer?: { valueInteger?: number }[]
  item?: Item[]
}

function find(items: Item[] | undefined, linkId: string): Item | undefined {
  for (const item of items ?? []) {
    if (item.linkId === linkId) return item
    const nested = find(item.item, linkId)
    if (nested) return nested
  }
  return undefined
}

/** Render `url` pre-answered with `answers`, press Submit, return what the renderer submitted. */
async function submitted(url: string, answers: Record<string, NativeAnswer>): Promise<{ item?: Item[] }> {
  const onSubmit = vi.fn()
  render(
    <Renderer
      fhirVersion="r4"
      questionnaire={QUESTIONNAIRE_BY_URL[url] as Q}
      defaultQuestionnaireResponse={nativeQr(url, answers) as unknown as QR}
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- see QuestionnaireView: hs-theme ships a broken .d.ts
      theme={theme}
      onSubmit={onSubmit}
    />,
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Submit' }))
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
  return onSubmit.mock.calls[0][0] as { item?: Item[] }
}

afterEach(cleanup)

describe('the form renderer evaluates the published expressions', () => {
  it('PHQ-9: Submit reaches the app, carrying the hidden calculated total', async () => {
    // 1 + 0 + 0 + 2 + 0 + 0 + 0 + 0 + 1 = 4
    const qr = await submitted(QUESTIONNAIRE_URLS['PHQ-9'], {
      q1: 'LA6569-3', q2: 'LA6568-5', q3: 'LA6568-5', q4: 'LA6570-1', q5: 'LA6568-5',
      q6: 'LA6568-5', q7: 'LA6568-5', q8: 'LA6568-5', q9: 'LA6569-3',
    })
    expect(find(qr.item, 'total-score')?.answer?.[0]?.valueInteger).toBe(4)
  })

  it('SBQ-R: the total sums the published item weights', async () => {
    // 3 + 3 + 2 + 1 = 9
    const qr = await submitted(QUESTIONNAIRE_URLS['SBQ-R'], { q1: '3a', q2: '3', q3: '2a', q4: '1' })
    expect(find(qr.item, 'total-score')?.answer?.[0]?.valueInteger).toBe(9)
  })
})
