// Catalogued tools that are PRODUCT FEATURES: the EHR shows, extracts or acts on
// data that already exists, so two systems have nothing to agree on and the IG
// publishes no ActivityDefinition for them (removed 2026-12-29). They keep their
// tool ids, their stage and their guide pages.
//
// Every other tool is derived from the IG (tools.ts). Add one here only if it
// exchanges nothing; `check:catalog` fails an entry whose id
// an ActivityDefinition also carries.

import type { StageId } from '@spier/fhir-artifacts/generated/stage-ids.generated'

export interface ProductTool {
  id: string
  name: string
  stageId: StageId
  purpose: string
  description: string
}

/** Shown where a published tool shows its ActivityDefinition's copyright notice. */
export const PRODUCT_TOOL_COPYRIGHT =
  'Written by SPiER. This feature reproduces no third-party instrument and needs no license.'

export const PRODUCT_TOOLS: readonly ProductTool[] = [
  {
    id: 'TL-026',
    name: 'Positive Screen Flag / Suicide-Risk Workflow Trigger',
    stageId: 'identify-possible-risk',
    purpose: 'Make positive screens actionable: chart flag, work-queue entry, notification, and next-step routing.',
    description:
      'Start the suicide-risk workflow after a positive screen from any enabled tool, or on clinical judgment. The Suicide Safer Care Pathway publishes the rule for what counts as a positive screen; how the EHR alerts the team is up to the product.',
  },
  {
    id: 'TL-037',
    name: 'Maintain Active Suicide-Safer Care Work Queue',
    stageId: 'track-risk-over-time',
    purpose: 'Keep every active suicide-risk patient visible in one place with clear ownership and due dates.',
    description:
      'Show every open suicide-safer care episode in one work queue, with risk status, last assessment, next reassessment due, safety plan status, open tasks, owner and escalation status. It stores nothing: each column is read from the episode, its tasks, or the assessments and care plans already on the record. The implementation guide lists the reads.',
  },
  {
    id: 'TL-043',
    name: 'Provide Reporting Dashboard / Aggregate View',
    stageId: 'measure-and-share',
    purpose:
      'Give clinicians, supervisors, and QI teams a routinely refreshed aggregate view of pathway performance.',
    description:
      'Present suicide-safer care activity as an aggregate view for clinicians, supervisors, care managers, QI teams, and administrators. It stores nothing: the measure tiles read summary measure reports, and the operational counts (screening volume, positive screens, active episodes, overdue items) read the same query as the work queue.',
  },
  {
    id: 'TL-044',
    name: 'Export Data / Analytics Extract',
    stageId: 'measure-and-share',
    purpose:
      'Make the structured pathway data available to analytics and evaluation without manual chart abstraction.',
    description:
      'Export suicide-safer care data for analytics, as structured fields and timestamps rather than narrative. Every SPiER profile already requires a discrete date, so the export is a bulk export of the resources the earlier stages produce, and a CSV or warehouse extract is a flattening of the same set.',
  },
]
