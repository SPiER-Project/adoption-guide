/**
 * @vitest-environment jsdom
 *
 * The one thing due, at imminent risk: an act with no form of its own.
 *
 * ⚠️ The card draws a button for the primary step. The emergency evaluation has
 * nothing to launch, so without the "Then" step an acute positive screen would
 * lose the button to the assessment it still needs.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { POPULATION_SCENARIOS } from '@spier/demo-population'
import { evaluatePathway } from '@spier/core/lib/pathwayEvaluation'
import { NextAction } from './NextAction'

afterEach(cleanup)

function renderFor(id: string, isToolEnabled = () => true) {
  const evaluation = evaluatePathway(POPULATION_SCENARIOS[id])
  render(
    <MemoryRouter>
      <NextAction evaluation={evaluation} isToolEnabled={isToolEnabled} />
    </MemoryRouter>,
  )
  return evaluation
}

describe('NextAction', () => {
  it('leads with the emergency evaluation, then names and launches the assessment', () => {
    renderFor('patient-005')
    expect(screen.getByRole('heading').textContent).toMatch(/not leave the patient alone/i)
    expect(document.querySelector('.next-action__instruction')?.textContent).toMatch(/emergency department/)
    expect(document.querySelector('.next-action__also')?.textContent).toBe(
      'Then Assess suicide risk after a positive screen',
    )
    expect(screen.getByRole('link', { name: 'Launch C-SSRS Screener' })).toBeDefined()
    // Named once: the step under "Then" is not repeated under "Also due".
    expect(screen.queryByText('Also due')).toBeNull()
  })

  it('still names the next step when its tool is turned off', () => {
    renderFor('patient-005', () => false)
    expect(screen.getByText('Then')).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Launch C-SSRS Screener' })).toBeNull()
  })

  it('draws no "Then" where the act has its own button', () => {
    const { primary } = renderFor('patient-003')
    expect(primary?.tool, 'patient-003 has nothing to launch — this case would check nothing').toBeTruthy()
    expect(screen.queryByText('Then')).toBeNull()
    expect(screen.getByRole('link', { name: primary!.tool!.label })).toBeDefined()
  })
})
