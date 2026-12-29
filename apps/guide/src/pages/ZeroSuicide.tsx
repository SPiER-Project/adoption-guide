/**
 * /guide/pathway/zero-suicide — where SPiER's eight stages sit in the Zero
 * Suicide framework, and which of its seven elements SPiER leaves alone.
 *
 * This was the IG page `zero-suicide-mapping.html` until 2026-12-29. It holds
 * no conformance content and its reader is a program lead, not an implementer,
 * so it lives here; `scripts/add-ig-redirects.mjs` keeps the old address
 * working. The argument for the mapping is docs/decisions/zero-suicide-mapping.md.
 *
 * ⚠️ **The draft notice is part of the content.** The Zero Suicide Institute has
 * not reviewed this mapping, and the short version the Tools page used to carry
 * did not say so. Remove the notice only when a review has happened.
 *
 * The stage names come from the pathway-stage CodeSystem through the catalog,
 * and `STAGE_MAPPING` is keyed by `StageId`, so a new or renamed stage is a
 * compile error here rather than a missing row.
 */
import { Link } from 'react-router-dom'
import { STAGES, type StageId } from '@spier/core/data/catalog/stages'
import { DataTable } from '@spier/ui/DataTable'
import { Notice } from '@spier/ui/Notice'
import '../css/SurfaceGuide.css'

const ELEMENTS = [
  {
    name: 'Lead',
    meaning: 'A leadership-driven, safety-oriented culture committed to reducing suicide',
    scope: 'Out of scope: organizational, above the EHR',
  },
  {
    name: 'Train',
    meaning: 'A competent, confident and caring workforce',
    scope: 'Out of scope: organizational, above the EHR',
  },
  {
    name: 'Identify',
    meaning: 'Systematically identify and assess suicide risk among all people receiving care',
    scope: 'In scope',
  },
  {
    name: 'Engage',
    meaning: 'Ensure every individual has a timely, adequate pathway to care',
    scope: 'In scope',
  },
  {
    name: 'Treat',
    meaning: 'Use effective, evidence-based treatments that target suicidality directly',
    scope: 'In scope (the pathway view of treatment)',
  },
  {
    name: 'Transition',
    meaning: 'Continuous contact and support, especially after acute care',
    scope: 'In scope',
  },
  {
    name: 'Improve',
    meaning: 'A data-driven quality-improvement approach',
    scope: 'In scope (measures and population views)',
  },
] as const

type ElementName = (typeof ELEMENTS)[number]['name']

const STAGE_MAPPING: Record<StageId, { element: ElementName; ehr: string }> = {
  'identify-possible-risk': {
    element: 'Identify',
    ehr: 'Capture a suicide-related signal (positive screen, behavioral cue) and indicate that further review is needed',
  },
  'clarify-risk': {
    element: 'Identify',
    ehr: 'Capture the nature, severity and context of risk via structured assessment',
  },
  'define-risk-picture': {
    element: 'Identify',
    ehr: 'Document the current risk status and the clinical reasoning that determines next steps',
  },
  'document-safety-actions': {
    element: 'Engage',
    ehr: 'Document concrete safety-promoting actions: safety planning, means counseling, lethal-means restriction',
  },
  'coordinate-handoffs': {
    element: 'Transition',
    ehr: 'Transfer suicide-safety information, responsibility and follow-up across people, settings and time',
  },
  'track-follow-up': {
    element: 'Transition',
    ehr: 'Track whether outreach (caring contacts, scheduled follow-ups) actually occurs after the encounter',
  },
  'track-risk-over-time': {
    element: 'Treat',
    ehr: 'Keep active suicide-safer care episodes visible, trackable and escalated when needed',
  },
  'measure-and-share': {
    element: 'Improve',
    ehr: 'Make pathway activity usable for reporting, quality improvement, accountability and information sharing',
  },
}

export function ZeroSuicide() {
  return (
    <div className="surface-guide">
      <section className="surface-guide__intro">
        <p>
          <a href="https://zerosuicide.edc.org/" target="_blank" rel="noopener noreferrer">Zero Suicide</a>{' '}
          is a framework for systematic suicide-safer care, organized around seven elements. SPiER
          implements its <strong>clinical workflow layers</strong>: the ones an EHR can run, store
          and exchange. This page shows which elements SPiER covers, and which it leaves to the
          organization.
        </p>
      </section>

      <Notice tone="info" title="Draft for Zero Suicide Institute review">
        This is SPiER&rsquo;s interpretation of publicly available Zero Suicide materials. The
        Institute has not yet reviewed it.
      </Notice>

      <section className="surface-guide__section" aria-labelledby="zero-suicide-elements">
        <h3 id="zero-suicide-elements" className="surface-guide__h3">The seven elements</h3>
        <DataTable framed>
          <thead>
            <tr>
              <th scope="col">Element</th>
              <th scope="col">What it means</th>
              <th scope="col">SPiER scope</th>
            </tr>
          </thead>
          <tbody>
            {ELEMENTS.map(element => (
              <tr key={element.name}>
                <td><strong>{element.name}</strong></td>
                <td>{element.meaning}</td>
                <td>{element.scope}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </section>

      <section className="surface-guide__section" aria-labelledby="zero-suicide-stages">
        <h3 id="zero-suicide-stages" className="surface-guide__h3">Where each SPiER stage fits</h3>
        <p>
          SPiER divides the five elements it covers into eight stages, each a step in the EHR
          workflow. The <Link to="/guide/tools">Tools</Link> page lists what belongs to each stage.
        </p>
        <DataTable framed>
          <thead>
            <tr>
              <th scope="col">SPiER stage</th>
              <th scope="col">Element</th>
              <th scope="col">What the EHR does at this stage</th>
            </tr>
          </thead>
          <tbody>
            {STAGES.map(stage => (
              <tr key={stage.id}>
                <td>{stage.orderIndex + 1}. <strong>{stage.title}</strong></td>
                <td>{STAGE_MAPPING[stage.id].element}</td>
                <td>{STAGE_MAPPING[stage.id].ehr}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
        <p>
          <em>Identify</em> spans three stages because the first signal, the structured assessment
          and the clinical decision are recorded separately, and each one leads to the next.{' '}
          <em>Transition</em> spans two because handing off care and confirming that the receiving
          side picked it up happen at different times.
        </p>
      </section>
    </div>
  )
}
