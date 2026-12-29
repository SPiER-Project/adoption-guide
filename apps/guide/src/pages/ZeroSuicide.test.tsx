/**
 * @vitest-environment jsdom
 *
 * The Zero Suicide page: a row per stage, a place for every element, and the
 * notice that nobody at the Institute has reviewed it.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { STAGES } from '@spier/core/data/catalog/stages'
import { ZeroSuicide } from './ZeroSuicide'

afterEach(cleanup)

const rows = (table: HTMLElement) =>
  within(table).getAllByRole('row').slice(1).map(row => [...row.querySelectorAll('td')].map(td => td.textContent ?? ''))

describe('SPiER and Zero Suicide', () => {
  it('says the mapping is a draft the Institute has not reviewed', () => {
    render(<MemoryRouter><ZeroSuicide /></MemoryRouter>)
    expect(screen.getByText('Draft for Zero Suicide Institute review')).toBeTruthy()
    expect(document.body.textContent).toContain('has not yet reviewed it')
  })

  it('places every stage in an element, and gives every in-scope element a stage', () => {
    render(<MemoryRouter><ZeroSuicide /></MemoryRouter>)
    const [elements, stages] = screen.getAllByRole('table').map(rows)
    expect(elements).toHaveLength(7)
    expect(stages.map(r => r[0])).toEqual(STAGES.map(s => `${s.orderIndex + 1}. ${s.title}`))
    const inScope = elements.filter(r => r[2].startsWith('In scope')).map(r => r[0])
    expect(inScope).toHaveLength(5)
    expect(new Set(stages.map(r => r[1]))).toEqual(new Set(inScope))
  })
})
