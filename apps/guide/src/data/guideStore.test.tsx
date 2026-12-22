/**
 * @vitest-environment jsdom
 *
 * The guide saves nothing a visitor enters: not a submitted form, not a rubric
 * score, and not what an earlier version of the guide left behind.
 */
import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { StoredResponse } from '@spier/core/types/fhir'
import appSource from '../App.tsx?raw'
import mainSource from '../main.tsx?raw'
import { EhrAdoptionRubric } from '../pages/EhrAdoptionRubric'
import { clearEarlierSavedEntries, guideDataSource } from './guideStore'

beforeEach(() => window.localStorage.clear())
afterEach(cleanup)

const entry: StoredResponse = {
  id: 'typed-by-a-visitor',
  questionnaireName: 'PHQ-9',
  completedAt: '2026-12-22T10:00:00.000Z',
  resource: {
    resourceType: 'QuestionnaireResponse',
    id: 'typed-by-a-visitor',
    status: 'completed',
    questionnaire: 'http://thespierproject.org/fhir/Questionnaire/PHQ-9',
  },
}

describe('what the guide keeps', () => {
  it('holds a submitted form while the page is open, and writes none of it to storage', async () => {
    await guideDataSource.saveResponse(null, entry, null)
    await guideDataSource.saveArtifact(null, { resourceType: 'Observation', id: 'o1' })

    expect(guideDataSource.getSliceSync(null).responses).toEqual([entry])
    expect(guideDataSource.getSliceSync(null).observations).toHaveLength(1)
    expect(window.localStorage).toHaveLength(0)
  })

  it('holds rubric answers across a visit to another page, and writes none to storage', () => {
    render(<EhrAdoptionRubric />)
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    cleanup()

    render(<EhrAdoptionRubric />)
    expect(screen.getAllByRole<HTMLInputElement>('checkbox')[0].checked).toBe(true)
    expect(window.localStorage).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Reset All' }))
    expect(screen.getAllByRole<HTMLInputElement>('checkbox')[0].checked).toBe(false)
  })

  it('removes what an earlier version saved, and touches no other key', () => {
    for (const key of ['spier-blank-slice', 'spier-patient-store', 'spier-ehr-rubric-v3', 'someone-elses']) {
      window.localStorage.setItem(key, '{}')
    }
    clearEarlierSavedEntries()
    expect(Object.keys(window.localStorage)).toEqual(['someone-elses'])
  })

  it('is what the app mounts, with the clean-up run before it', () => {
    // Read as text: mounting the whole app says nothing about which source it
    // was given, and the provider's default is the one that saves.
    expect(appSource).toContain('<PatientProvider dataSource={guideDataSource}>')
    expect(mainSource).toMatch(/clearEarlierSavedEntries\(\)\s+bootstrap\(App\)/)
  })
})
