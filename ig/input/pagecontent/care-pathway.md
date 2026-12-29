The **Suicide Safer Care Pathway** is SPiER's clinical protocol published as a
FHIR artifact:
[PlanDefinition/SPiERSuicideSaferCarePathway](PlanDefinition-SPiERSuicideSaferCarePathway.html).
It is the *Act* layer of the
[Capture → Translate → Act model](how-to-read.html#capture-translate-act): a
course of care a machine can read, a CDS engine can evaluate, and a quality
measure can be scored against.

### What it encodes

Four steps, in order:

1. **Screen** (*Identify Possible Risk*): administer a universal screen that
   carries a suicidality item, as part of ongoing depression screening.
2. **Gate, then assess** (*Clarify Risk*): on a positive screen, administer a
   suicide-risk assessment that yields a harmonized risk tier. A negative
   assessment exits the pathway: none of the obligations below apply.
3. **Branch by tier** (*Define the Risk Picture*): one action group per risk
   tier carrying that tier's obligations: crisis resources at every tier, a
   collaborative safety plan from moderate upward, reassessment on the
   published per-tier cadence, and the high-risk-only protocol (the direct
   question at every contact, the STAT safety evaluation, the
   missed-appointment outreach protocol). At imminent risk an emergency
   evaluation comes before all of them.
4. **Clinician guidance**: steps the pathway *prompts* and a clinician
   performs: the problem-list entry, and the tier's frequency of patient
   contact.

### The branch reads the tier, not the tool

Each tier group is gated on an applicability condition over the episode's
`episode-current-risk-tier` extension, which caches the most recent
[SPiER Suicide Risk Concept](StructureDefinition-spier-suicide-risk-concept.html)
Observation, LOINC `93374-7` valued from
[SPiERSuicideRiskTier](CodeSystem-spier-suicide-risk-tier.html). When the most
recent Observations share a time and record different tiers, the highest is the
current tier. The gate is the same
expression shape, over the same extension and code system, that
[PlanDefinition/SPiERReassessmentSchedule](PlanDefinition-SPiERReassessmentSchedule.html)
uses for its cadences, so an engine that evaluates one evaluates the other.
Each plan declares the data its conditions read, as a query in the standard
[variable](http://hl7.org/fhir/StructureDefinition/variable) extension. An
engine supplies only `%subject`, the patient the plan is applied to.

The consequence is the point: **the obligations attach to the tier.** Two
patients who reach `moderate` by different instruments are owed the same
things, and a site can change instruments without rewriting the protocol.

**Transportability.** Every clinical step is coded by *what it accomplishes*.
The instruments named on the steps by `definitionCanonical`,
[AdministerPHQ9](ActivityDefinition-AdministerPHQ9.html) and
[AdministerCSSRSScreener](ActivityDefinition-AdministerCSSRSScreener.html),
are the **demonstrated realization**, the pair SPiER ships end to end, not the
requirement: any instrument with a published crosswalk into
`SPiERSuicideRiskTier` satisfies the same step, and each step says so in its
own `action.documentation`. Two details are load-bearing: the assessment
variant is the **C-SSRS Screener with Triage Points**, the one form that
publishes the item-to-risk-level assignment the tiers depend on; and the gate is
on a **positive screen**. It opens on a
[SPiER Suicide Risk Concept](StructureDefinition-spier-suicide-risk-concept.html)
interpreted `POS` and tagged with the screening stage, whichever instrument
produced it, or on a PHQ-9 item 9 of `1` or more recorded without that concept.
A site that screens with another instrument writes the concept to use the gate.

**The cadence has exactly one home.** Each tier group reaches its reassessment
interval by `definitionCanonical` to
[SPiERReassessmentSchedule](PlanDefinition-SPiERReassessmentSchedule.html);
the pathway references the cadence and never restates it. There is no
`timingDuration` and no numeric interval anywhere in the pathway artifact.

### What is deliberately not encoded

A published protocol must not encode what is not settled. Each of these is
stated by the source diagram and absent from the artifact, blocked on an open
clinical question:

| Not encoded | Why |
|---|---|
| **Step-down criteria** | the de-escalation rule combines four conditions and has an asymmetry nobody has confirmed is intentional; publishing it would tell a site to lower risk on an unreviewed rule |
| **Milestone events** | the diagram's list is explicitly open-ended, so a code system would read as complete when it is not |
| **A "historical" tier** | `SPiERSuicideRiskTier` has no `historical` code: the C-SSRS itself scores that response pattern **Moderate**, and whether it belongs as a history flag rather than a tier is open |
| **Frequency of patient contact** | whether it is one rule with the reassessment cadence or two is open, so the obligation is published as prose and no interval |

`no-risk` has no group, because a no-risk patient is not on the pathway at all.

**The `imminent` tier is encoded ahead of clinical review.** The source diagram
stops at high risk. SPiER added the tier so that it has a stated first action:
do not leave the patient alone, and get an emergency evaluation. The high-tier
obligations follow, without a routine reassessment. Still to be confirmed by a
clinician are that first action, whether the high-tier obligations apply after
it, and whether an acute positive ASQ belongs at this tier.

### SPiER never writes a diagnosis code

The problem-list step carries no `definition[x]`. That is the FHIR shape for "the
clinician does this and SPiER prompts". A problem-list entry is a clinician's
assertion; a screen is a signal that one may be warranted
([Conformance](conformance.html) states the SHALL NOT). What the step *does*
carry is the verified coding: SNOMED CT as primary, which is what US problem
lists store, with the billable ICD-10-CM crosswalk named in the documentation
text for sites that need it.

**Those ICD-10-CM codes are for billing and for finding patients who may need
review, not for tracking.** They carry no risk tier, a history code stays true
after care ends, and a search on codes misses patients whose risk appears only
in the notes. Track who is in active care with the
[suicide-risk episode](StructureDefinition-spier-suicide-risk-episode.html), and
current risk with the
[SPiER Suicide Risk Concept](StructureDefinition-spier-suicide-risk-concept.html).
`T14.91` needs its seventh character: `T14.91XA` for the initial encounter,
`T14.91XD` for a subsequent encounter, `T14.91XS` for sequela.

### Measurement, and the KPI gaps

The source diagram states three KPIs. The pathway names the Stage-8 Measures
that answer them as `relatedArtifact`, and **no Measure was invented to make
the list look complete**:

| KPI | Measure | Coverage |
|---|---|---|
| Positive screen → clarifying assessment | [SPiERScreenToAssessment](Measure-SPiERScreenToAssessment.html) | **Full.** Generalized to the pathway-stage tags, so substituting an instrument does not break it. |
| Positive assessment → problem-list entry / risk flag | [SPiERRiskStatusDocumented](Measure-SPiERRiskStatusDocumented.html) | **Partial.** The risk-status half is measured; the problem-list half cannot be, because SPiER never writes a `Condition` from a screen and so has no numerator. |
| Safety plan / resources provided, per tier | [SPiERSafetyPlanBeforeDischarge](Measure-SPiERSafetyPlanBeforeDischarge.html) | **Partial.** Anchored on a care transition. Its two gaps: not stratified by tier and not counting crisis-resource sharing. |

### The pathway in specific settings

This pathway is written for ongoing care and names no setting. A care setting
changes who does each step, when, and what surrounds it: precautions,
observation, admission, and discharge. It does not change what a positive screen
or a risk tier means. So each setting is its own `clinical-protocol` PlanDefinition that
applies this one:

| Setting | PlanDefinition | Status |
|---|---|---|
| Emergency department | [SPiEREDSuicideCarePathway](PlanDefinition-SPiEREDSuicideCarePathway.html) | Follows the HL7 Behavioral Health working group's emergency department scenario; only the steps the working group circulated are encoded. |
| Inpatient psychiatric care | [SPiERInpatientSuicideCarePathway](PlanDefinition-SPiERInpatientSuicideCarePathway.html) | **Draft, awaiting clinical review.** Written from one inpatient subject-matter walkthrough; what it left open is not encoded. |

The two directions are both on the artifacts: this pathway lists each setting
as `relatedArtifact` `composed-of`, and each setting names this pathway as
`derived-from`. A setting declares where it applies as `useContext` **venue**,
never `focus`, and carries **no tier branch**: what each tier is owed is
stated once, here. The emergency department pathway reaches the inpatient one
as a step: its admission action's `definitionCanonical` is the inpatient
PlanDefinition, which is how an engine applies one protocol from inside another.

Each setting says which patients a step is for:

- **After a positive screen:** the step carries the same condition as the
  assessment step above.
- **Clinical judgment or local policy**, such as admission: the step carries
  `requiredBehavior` `could`, so an engine offers it and does not order it.
- **At high or imminent risk:** the inpatient per-shift reassessment.
- **Every patient:** a step with none of these, such as screening.

### Related artifacts

- [SPiERReassessmentSchedule](PlanDefinition-SPiERReassessmentSchedule.html):
  the per-tier reassessment cadence this pathway references.
- The eight stage PlanDefinitions (under *The care pathway (Act)* on the
  [Artifacts](artifacts.html) page), each a `workflow-definition` cataloguing what a stage *can*
  contain. Each is a menu: its activities carry `requiredBehavior` `could`, so
  an engine offers them and does not order them all. This pathway is a `clinical-protocol`: one course of care drawn from
  that catalogue, which is what the stage codes on its action groups tie back to.
- [Measures](measurement.html): how the Measures above are scored.
