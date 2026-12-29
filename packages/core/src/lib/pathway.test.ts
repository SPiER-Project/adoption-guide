import { describe, it, expect } from 'vitest'
import {
  CLINICIAN_FACING_URL,
  loadPathway,
  loadSettingPathway,
  parsePathway,
  parseProtocol,
  PATHWAY_URL,
  type PathwayAction,
} from './pathway'
import { RISK_TIER_SYSTEM } from './riskEpisode'
import { PATHWAY_STAGE_SYSTEM } from './patientPathway'

/**
 * Two halves, and the second is the one that matters.
 *
 * The first asserts what the published artifact currently says — a thin layer,
 * because restating the FSH in a test only proves the parser can read today's
 * file.
 *
 * The second plants a defect per rule and proves the parser THROWS. Every one
 * of those rules exists because the silent alternative is a page that omits a
 * step the published protocol states, and a parse that skips what it cannot
 * read is the #232 / #261 failure mode in module form.
 */

const flatten = (actions: PathwayAction[], out: PathwayAction[] = []): PathwayAction[] => {
  for (const a of actions) {
    out.push(a)
    flatten(a.children, out)
  }
  return out
}

/** A minimal well-formed pathway, so each defect below is the only thing wrong. */
function minimalPlan() {
  return {
    resourceType: 'PlanDefinition',
    url: PATHWAY_URL,
    version: '9.9.9',
    title: 'Test pathway',
    action: [
      {
        id: 'branch',
        title: 'Tier branch',
        code: [{ coding: [{ system: PATHWAY_STAGE_SYSTEM, code: 'define-risk-picture', display: 'Define the Risk Picture' }] }],
        action: [
          {
            id: 'tier-low',
            title: 'Low risk',
            code: [{ coding: [{ system: RISK_TIER_SYSTEM, code: 'low', display: 'Low risk' }] }],
            action: [
              {
                id: 'low-obligation',
                title: 'Do the thing',
                definitionCanonical: 'http://example.org/fhir/ActivityDefinition/Thing',
              },
            ],
          },
        ],
      },
    ],
  }
}

describe('the published pathway artifact', () => {
  const model = loadPathway()

  it('marks the notes a clinician is shown, and only those', () => {
    // Every note on the protocol, by step and label, with its marker. The
    // clinician's view of the protocol renders the `true` ones and nothing else
    // (PathwayView); this is the list a change to the FSH has to agree with.
    const marked: string[] = []
    const walk = (actions: typeof model.steps) => {
      for (const action of actions) {
        for (const doc of action.documentation) if (doc.clinicianFacing) marked.push(`${action.id}: ${doc.label}`)
        walk(action.children)
      }
    }
    walk(model.steps)
    expect(marked).toEqual([
      'screen: Entry points',
      'assess-risk: Negative screen',
      'assess-risk: Negative assessment exits the pathway',
      'administer-cssrs-screener: Instrument variant',
      'low-share-crisis-resources: Emotional Fire Safety Plan',
      'low-reassessment: Clinical judgment',
      'moderate-share-crisis-resources: Emotional Fire Safety Plan',
      'moderate-safety-plan: Review at each contact',
      'moderate-reassessment: Clinical judgment',
      'high-share-crisis-resources: Emotional Fire Safety Plan',
      'high-safety-plan: Review at each contact',
      'high-reassessment: Clinical judgment',
      'high-every-contact-question: Every contact',
      'imminent-emergency-evaluation: Until',
      'imminent-share-crisis-resources: Emotional Fire Safety Plan',
      'imminent-safety-plan: Review at each contact',
      'imminent-every-contact-question: Every contact',
      'problem-list-entry: Usual entries',
      'problem-list-entry: ICD-10-CM crosswalk (billing)',
      'send-caring-contacts: Opt-out',
    ])
  })

  it('loads the generated PlanDefinition, with its provenance', () => {
    expect(model.url).toBe(PATHWAY_URL)
    expect(model.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(model.title).toBeTruthy()
    // The provenance strip shows the raw artifact; it must be the artifact.
    expect((model.raw as { resourceType?: string }).resourceType).toBe('PlanDefinition')
  })

  it('reads the stage spine as the top-level groups, in order', () => {
    expect(model.steps.map(s => s.id)).toEqual([
      'screen',
      'assess-risk',
      'tier-branch',
      'clinician-guidance',
      'after-transition',
    ])
    expect(model.steps.map(s => s.stage?.code)).toEqual([
      'identify-possible-risk',
      'clarify-risk',
      'define-risk-picture',
      'define-risk-picture',
      'track-follow-up',
    ])
  })

  it('finds the tier branch structurally, covering low / moderate / high / imminent', () => {
    expect(model.tierBranch.group.id).toBe('tier-branch')
    expect(model.tierBranch.tiers.map(t => t.tier?.code)).toEqual(['low', 'moderate', 'high', 'imminent'])
    // Every tier group is gated, and on the same episode extension.
    for (const tier of model.tierBranch.tiers) {
      expect(tier.conditions).toHaveLength(1)
      expect(tier.conditions[0].expression).toContain('episode-current-risk-tier')
    }
  })

  it('carries the obligations and their realizing artifacts', () => {
    const high = model.tierBranch.tiers.find(t => t.tier?.code === 'high')!
    const canonicals = high.children.map(c => c.definitionCanonical).filter(Boolean)
    expect(canonicals).toContain('http://thespierproject.org/fhir/ActivityDefinition/ShareCrisisResources')
    expect(canonicals).toContain('http://thespierproject.org/fhir/ActivityDefinition/AdministerStanleyBrown')
    // The cadence is REFERENCED, never restated — the whole point of the FSH's
    // no-timing rule, seen from the render side.
    expect(canonicals).toContain('http://thespierproject.org/fhir/PlanDefinition/SPiERReassessmentSchedule')
    // The three documentation-only high-risk extras have no definition at all.
    expect(high.children.filter(c => !c.definitionCanonical).map(c => c.id)).toEqual([
      'high-every-contact-question',
      'high-stat-safety-evaluation',
      'high-missed-appointment-outreach',
    ])
  })

  it('reads the positive-screen gate as a condition plus two triggers, any screen first', () => {
    const assess = model.steps.find(s => s.id === 'assess-risk')!
    expect(assess.conditions[0].language).toBe('text/fhirpath')
    expect(assess.conditions[0].expression).toContain('>= 1')
    expect(assess.triggers.map(t => t.type)).toEqual(['data-added', 'data-added'])
    expect(assess.triggers[0].data[0]).toContain('spier-suicide-risk-concept')
    expect(assess.triggers[1].data[0]).toContain('44260-8')
  })

  it('keeps every documentation note renderable', () => {
    const all = flatten(model.steps)
    const docs = all.flatMap(a => a.documentation)
    expect(docs.length).toBeGreaterThan(0)
    for (const d of docs) expect(d.display || d.url || d.resource).toBeTruthy()
  })

  it('surfaces the KPI relatedArtifacts', () => {
    expect(model.relatedArtifacts.length).toBe(3)
    expect(model.relatedArtifacts.map(r => r.label)).toEqual(['KPI 1', 'KPI 2 (in part)', 'KPI 3 (in part)'])
  })

  // ⚠️ The setting pathways are relatedArtifacts in the JSON, and the
  // provenance panel titles relatedArtifacts "Measured by". Lifted out, they
  // cannot be shown as measures; left in, the KPI assertion above would still
  // pass on a list that grew two non-measures, so this asserts the split itself.
  it('lifts the setting pathways out of relatedArtifacts', () => {
    expect(model.settingPathways.map(s => s.label)).toEqual(['Emergency department', 'Inpatient psychiatric care'])
    expect(model.relatedArtifacts.some(r => r.type === 'composed-of')).toBe(false)
    expect(model.venues).toEqual([])
  })
})

describe('the setting pathways, as published', () => {
  const core = loadPathway()

  it.each(core.settingPathways.map(s => [s.label, s.resource!] as const))(
    '%s loads, names the core pathway as its source, and declares its setting',
    (_label, url) => {
      const setting = loadSettingPathway(url)
      expect(setting.url).toBe(url)
      expect(setting.derivedFrom.map(d => d.resource)).toEqual([PATHWAY_URL])
      expect(setting.venues.length).toBeGreaterThan(0)
      expect(setting.steps.length).toBeGreaterThan(3)
      expect(setting.relatedArtifacts.some(r => r.type === 'derived-from')).toBe(false)
    },
  )

  it('the emergency department hands over to inpatient care as a step', () => {
    const [ed, inpatient] = core.settingPathways.map(s => loadSettingPathway(s.resource!))
    const handover = flatten(ed.steps).find(a => a.definitionCanonical === inpatient.url)
    expect(handover?.title).toMatch(/admit/i)
  })

  it('refuses a canonical the core pathway does not list as a setting', () => {
    expect(() => loadSettingPathway('http://thespierproject.org/fhir/PlanDefinition/SPiERReassessmentSchedule')).toThrow(
      /not one of the core pathway's setting pathways/,
    )
  })
})

describe('the parser refuses what it cannot read', () => {
  it('accepts the minimal well-formed plan (so each case below isolates one defect)', () => {
    expect(() => parsePathway(minimalPlan())).not.toThrow()
  })

  it('throws on a non-PlanDefinition', () => {
    expect(() => parsePathway({ resourceType: 'Questionnaire' })).toThrow(/not a PlanDefinition/)
    expect(() => parsePathway(null)).toThrow(/not a PlanDefinition/)
  })

  it('throws when the artifact has no version — the provenance strip states one', () => {
    const plan = minimalPlan() as Record<string, unknown>
    delete plan.version
    expect(() => parsePathway(plan)).toThrow(/no version/)
  })

  it('throws on a pathway with no actions rather than rendering an empty protocol', () => {
    const plan = { ...minimalPlan(), action: [] }
    expect(() => parsePathway(plan)).toThrow(/no actions/)
  })

  it('throws on an action with no id or no title', () => {
    const noId = minimalPlan()
    delete (noId.action[0] as Record<string, unknown>).id
    expect(() => parsePathway(noId)).toThrow(/has no id/)

    const noTitle = minimalPlan()
    delete (noTitle.action[0] as Record<string, unknown>).title
    expect(() => parsePathway(noTitle)).toThrow(/has no title/)
  })

  it('throws on a coding system the model does not draw', () => {
    const plan = minimalPlan()
    // Not a real external system on purpose: check:codings verifies every
    // LOINC/SNOMED/THO code+display literal in this tree against tx.fhir.org,
    // and a deliberately-fake SNOMED coding is indistinguishable from drift —
    // this fixture was `http://snomed.info/sct#1234` until the gate's first
    // post-#455 run flagged it (#458). The test's contract is only "a system
    // the model does not draw", which an example.org system states just as well.
    plan.action[0].code[0].coding.push({ system: 'http://example.org/not-a-pathway-system', code: '1234', display: 'Something' })
    expect(() => parsePathway(plan)).toThrow(/does not\s+know|which this render model/)
  })

  it('throws on two stage codings or two tier codings on one action', () => {
    const twoStages = minimalPlan()
    twoStages.action[0].code[0].coding.push({ system: PATHWAY_STAGE_SYSTEM, code: 'clarify-risk', display: 'Clarify Risk' })
    expect(() => parsePathway(twoStages)).toThrow(/two pathway-stage codings/)

    const twoTiers = minimalPlan()
    twoTiers.action[0].action[0].code[0].coding.push({ system: RISK_TIER_SYSTEM, code: 'high', display: 'High risk' })
    expect(() => parsePathway(twoTiers)).toThrow(/two risk-tier codings/)
  })

  it('throws on definitionUri, which resolves to nothing a reader can fetch', () => {
    const plan = minimalPlan()
    ;(plan.action[0].action[0].action[0] as Record<string, unknown>).definitionUri = 'http://example.org/thing'
    expect(() => parsePathway(plan)).toThrow(/definitionUri/)
  })

  it('throws on a documentation entry with nothing to render', () => {
    const plan = minimalPlan()
    ;(plan.action[0] as Record<string, unknown>).documentation = [{ type: 'documentation', label: 'Empty' }]
    expect(() => parsePathway(plan)).toThrow(/carries no display, url or resource/)
  })

  it('reads the clinician-facing marker, and treats an unmarked note as the implementer\'s', () => {
    const plan = minimalPlan()
    ;(plan.action[0] as Record<string, unknown>).documentation = [
      { type: 'documentation', label: 'Marked', display: 'Do this.', extension: [{ url: CLINICIAN_FACING_URL, valueBoolean: true }] },
      { type: 'documentation', label: 'Marked false', display: 'Why.', extension: [{ url: CLINICIAN_FACING_URL, valueBoolean: false }] },
      { type: 'documentation', label: 'Unmarked', display: 'Also why.' },
    ]
    const docs = parsePathway(plan).steps[0].documentation
    expect(docs.map(d => [d.label, d.clinicianFacing])).toEqual([
      ['Marked', true],
      ['Marked false', false],
      ['Unmarked', false],
    ])
  })

  it('throws on a malformed clinician-facing marker rather than hiding the note', () => {
    for (const extension of [
      [{ url: CLINICIAN_FACING_URL, valueBoolean: 'true' }],
      [{ url: CLINICIAN_FACING_URL }],
      [{ url: CLINICIAN_FACING_URL, valueBoolean: true }, { url: CLINICIAN_FACING_URL, valueBoolean: true }],
    ]) {
      const plan = minimalPlan()
      ;(plan.action[0] as Record<string, unknown>).documentation = [{ type: 'documentation', display: 'x', extension }]
      expect(() => parsePathway(plan)).toThrow(/malformed clinician-facing marker/)
    }
  })

  it('throws on a condition with no expression rather than showing an ungated step', () => {
    const plan = minimalPlan()
    ;(plan.action[0].action[0] as Record<string, unknown>).condition = [{ kind: 'applicability', expression: { language: 'text/fhirpath' } }]
    expect(() => parsePathway(plan)).toThrow(/no expression\.expression/)
  })

  it('throws when there is no tier branch at all', () => {
    const plan = minimalPlan()
    delete (plan.action[0].action[0] as Record<string, unknown>).code
    expect(() => parsePathway(plan)).toThrow(/no tier branch/)
  })

  it('throws when two groups branch on tiers', () => {
    const plan = minimalPlan()
    plan.action.push({
      id: 'second-branch',
      title: 'Another branch',
      code: [{ coding: [{ system: PATHWAY_STAGE_SYSTEM, code: 'clarify-risk', display: 'Clarify Risk' }] }],
      action: [
        {
          id: 'other-low',
          title: 'Low risk again',
          code: [{ coding: [{ system: RISK_TIER_SYSTEM, code: 'low', display: 'Low risk' }] }],
          action: [],
        },
      ],
    })
    expect(() => parsePathway(plan)).toThrow(/2 tier branches/)
  })

  it('parses a protocol with no tier branch as a protocol, and refuses it as the core pathway', () => {
    const plan = minimalPlan()
    plan.action[0].action = []
    expect(() => parseProtocol(plan)).not.toThrow()
    expect(() => parsePathway(plan)).toThrow(/no tier branch found/)
  })

  it('throws on a setting link that names no resource', () => {
    const plan = { ...minimalPlan(), relatedArtifact: [{ type: 'composed-of', label: 'Nowhere' }] }
    expect(() => parseProtocol(plan)).toThrow(/composed-of relatedArtifact names no resource/)
  })

  it('throws when the tier branch mixes tiered and untiered children', () => {
    const plan = minimalPlan()
    plan.action[0].action.push({
      id: 'stray',
      title: 'Not a tier',
      action: [],
    } as unknown as (typeof plan.action)[0]['action'][number])
    expect(() => parsePathway(plan)).toThrow(/mixes tier-gated children/)
  })
})
