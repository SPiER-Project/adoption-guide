// =============================================================
// The Suicide Safer Care Pathway, as a published clinical protocol
// =============================================================
// Phase 2 of docs/plans/suicide-safer-care-pathway.md. The requirements source
// is the one-page *Suicide Safer Care Pathway* diagram, transcribed verbatim in
// docs/reference/suicide-safer-care-pathway-spec.md; every claim below traces
// to a section of that transcription.
//
// ─── What this artifact is, and what the stage PDs are ───────
//
// pathway-stages.fsh publishes eight PlanDefinitions, one per SPiER pathway
// stage, each a `#workflow-definition` cataloguing *what a stage can contain*.
// They are a menu. This one is a `#clinical-protocol`: a single ordered course
// of care — screen, gate, assess, branch by tier, act — that an organization
// adopts. The two are complementary, and the stage codes on the groups below
// are what ties this protocol back to that catalogue.
//
// ─── Transportability: coded by what it accomplishes ─────────
//
// Decision 4 of the plan. Each clinical step is named by what it accomplishes
// and gated on the harmonized concept layer (LOINC 93374-7 +
// SPiERSuicideRiskTier, concept-layer.fsh), not on an instrument. PHQ-9 and the
// C-SSRS Screener appear as `definitionCanonical` — the *demonstrated
// realization*, the pair this repo actually ships end to end — so a site that
// licenses a different instrument satisfies the same step by feeding the same
// concept. That rule is written onto each step as `action.documentation` rather
// than left to this comment, because a partner reads the artifact, not the FSH.
//
// ─── The cadence is REFERENCED, never restated ───────────────
//
// ⚠️ There is deliberately NO `timingDuration`, and no numeric interval of any
// kind, anywhere in this file. The reassessment cadence has exactly one home:
// PlanDefinition/SPiERReassessmentSchedule (risk-episode.fsh). It is already
// stated three times — the PlanDefinition, packages/core/src/lib/reassessment.ts,
// and the CQL's ReassessmentIntervalDays — and `npm run check:reassessment`
// exists to tie those three together. A fourth statement here is precisely the
// defect that gate is built against, so each tier group reaches the cadence by
// `definitionCanonical` instead. `npm run check:pathway` makes that mechanical.
//
// The same restraint applies to the diagram's *frequency of patient contact*
// row: the diagram states it separately from reassessment cadence, with values
// that coincide at Moderate and High but differ at Low and Historical (see the
// spec doc, "Frequency of patient contact"). Until the clinical team says
// whether that is one rule or two, encoding numbers here would either duplicate
// the reassessment cadence or invent a second one. The action below records the
// obligation and points at the spec; it publishes no interval.
//
// ─── Deliberately NOT encoded (open clinical questions) ──────
//
// The status-claim discipline for a published protocol: this artifact must
// not encode what is not settled.
// Three things from the diagram are therefore absent, each blocked on an open
// question in docs/plans/suicide-safer-care-pathway.md:
//
//   1. STEP-DOWN CRITERIA (plan question 3). The diagram's Low/Moderate/High
//      reduction rules combine a "No"-streak, a milestone-event window, a
//      minimum time-in-tier and psychiatric-consultant agreement, and the
//      streak length is asymmetric (30 days at Low/Moderate, 90 at High) in a
//      way nobody has confirmed is intentional. Publishing it would tell a site
//      to de-escalate risk on an unreviewed rule.
//   2. MILESTONE EVENTS (same question). The diagram's list is explicitly
//      open-ended — "include, but are not limited to" — so there is no closed
//      vocabulary to publish, and a partial CodeSystem would read as complete.
//   3. THE HISTORICAL TIER / FLAG (plan question 2, shared with
//      docs/plans/suicide-care-dashboard.md Gap 3). SPiERSuicideRiskTier has no
//      `historical` code, and the Phase 1b verification found the published
//      C-SSRS scores that response pattern as *Moderate* — the diagram's fourth
//      tier is diagram-level structure the instrument does not assert. Whether
//      it is an orthogonal history flag rather than an ordinal tier is the open
//      question, so the tier branch below has no historical group. `no-risk`
//      stays out because such a patient is not on the pathway.
//
// ─── Encoded AHEAD of clinical review: the imminent tier ─────
//
// ⚠️ `imminent` WAS on the list above until 2026-12-22. Leaving it out did not
// leave the question open: a consumer with no group for the tier falls back to
// something, and SPiER's own fell back to the high group and led with a safety
// plan, on a chart whose BSSA said "send to the emergency department; do not
// leave alone". So it is encoded, provisionally (Brad, 2026-12-22), from words
// SPiER already publishes: the BSSA's emergency disposition (bssa.fsh) and the
// tier's own definition (concept-layer.fsh).
//
// TO CONFIRM with a clinician (docs/decisions/pathway-not-encoded.md, §
// "Provisional: the imminent tier"): that this is the right first action, that
// the high-risk obligations still follow it, and that an acute positive ASQ
// belongs at this tier at all (crosswalk-asq.fsh, still PENDING sign-off).
//
// The Care Pathway IG page (ig/input/pagecontent/care-pathway.md) states all
// three as pending, from page copy — not from this artifact.
// =============================================================


Instance: SPiERSuicideSaferCarePathway
InstanceOf: PlanDefinition
Title: "Suicide Safer Care Pathway"
Description: "The SPiER suicide-safer care clinical protocol: universal depression screening with a suicidality item, a positive-screen gate, a clarifying suicide-risk assessment, and the obligations that follow from the resulting risk tier."
Usage: #definition
* insert OpenEpisodeVariable
* insert LatestItem9Variable
* insert RiskConceptsVariable
* url = "http://thespierproject.org/fhir/PlanDefinition/SPiERSuicideSaferCarePathway"
* name = "SPiERSuicideSaferCarePathway"
* version = "0.1.0"
* title = "Suicide Safer Care Pathway"
* status = #draft
* experimental = true
* publisher = "SPiER"
* description = "One ordered course of suicide-safer care: screen every patient with an instrument carrying a suicidality item, proceed on a positive result, clarify the risk with a suicide-risk assessment, and then apply the obligations that the resulting harmonized risk tier carries. Those obligations are crisis resources at every tier, collaborative safety planning from moderate upward, reassessment on the published cadence at low, moderate and high, and an emergency evaluation first at imminent. Steps are coded by what they accomplish and gated on the instrument-agnostic concept layer, so a site using different instruments satisfies the same protocol; the PHQ-9 and C-SSRS Screener referenced here are the demonstrated realization, not the requirement."
* purpose = "Make an organization's suicide-safer care protocol machine-readable, so that the step a patient is owed can be derived from their record rather than remembered, and so that the same protocol can be rendered, evaluated by a CDS engine, and measured against the same published definition."
// A protocol, not a menu of stage capabilities — see the header. The stage PDs
// in pathway-stages.fsh are #workflow-definition; this one is the course of care
// that draws on them.
* type = http://terminology.hl7.org/CodeSystem/plan-definition-type#clinical-protocol
// No `useContext` focus: unlike the eight stage PlanDefinitions, this protocol
// spans stages. Which stage a step belongs to is carried per action group as an
// `action.code` on SPiERPathwayStage, and `npm run check:pathway` asserts every
// one of those resolves to the canonical stage list.

// ─── The diagram's KPIs, as published Measures ───────────────
//
// The spec doc's "Key Performance Indicators" section states exactly three. Two
// have a modeled Stage-8 Measure that answers the same question, and one is
// answered only in part — measure-and-share.fsh is the authority, and no
// Measure is invented here to make the list look complete. The IG page names
// the unmatched half explicitly rather than leaving it to be rediscovered.
* relatedArtifact[+].type = #depends-on
* relatedArtifact[=].label = "KPI 1"
* relatedArtifact[=].display = "Percentage of patients with a positive screen who receive a clarifying suicide-risk assessment. The diagram states this as PHQ-9 Q9 positive followed by the C-SSRS Screener; the Measure generalizes it to the pathway-stage tags, so substituting an instrument does not break the measurement."
* relatedArtifact[=].resource = "http://thespierproject.org/fhir/Measure/SPiERScreenToAssessment"
* relatedArtifact[+].type = #depends-on
* relatedArtifact[=].label = "KPI 2 (in part)"
* relatedArtifact[=].display = "Percentage of patients with a positive assessment whose risk status is documented as discrete data. This Measure covers the risk-status half of the diagram's KPI 2; the problem-list half is not measured, because SPiER never writes a Condition from a screen and so has no numerator it can compute. See the Care Pathway page."
* relatedArtifact[=].resource = "http://thespierproject.org/fhir/Measure/SPiERRiskStatusDocumented"
* relatedArtifact[+].type = #depends-on
* relatedArtifact[=].label = "KPI 3 (in part)"
* relatedArtifact[=].display = "Percentage of patients whose safety plan is in place, and whose own copy is documented, at a care transition. The diagram's KPI 3 asks the question per risk tier and includes crisis resources; this Measure is transition-anchored and not tier-stratified, so it answers part of it. See the Care Pathway page."
* relatedArtifact[=].resource = "http://thespierproject.org/fhir/Measure/SPiERSafetyPlanBeforeDischarge"
// ─── The setting pathways that apply this protocol ───────────
//
// setting-pathways.fsh says what these are. `#composed-of` and not an action:
// an action with no condition is a step an engine would apply to every patient,
// and a setting is where the patient IS, not a step this protocol takes. Each
// setting pathway names this one back as `#derived-from`; check:pathway holds
// the two directions in agreement. The guide lists the settings from these
// entries, so a third setting appears there by being added here.
* relatedArtifact[+].type = #composed-of
* relatedArtifact[=].label = "Emergency department"
* relatedArtifact[=].display = "This pathway as applied in an emergency department: screening at triage, immediate safety, assessment, care while the patient remains in the department, and discharge or admission."
* relatedArtifact[=].resource = "http://thespierproject.org/fhir/PlanDefinition/SPiEREDSuicideCarePathway"
* relatedArtifact[+].type = #composed-of
* relatedArtifact[=].label = "Inpatient psychiatric care"
* relatedArtifact[=].display = "This pathway as applied during an inpatient psychiatric stay: screening on admission, per-shift reassessment, safety planning from admission, and a co-signed safety plan at discharge. A draft awaiting clinical review."
* relatedArtifact[=].resource = "http://thespierproject.org/fhir/PlanDefinition/SPiERInpatientSuicideCarePathway"
// The Emotional Fire Safety Plan is a NowMattersNow patient-education artifact,
// not a SPiER tool. Plan question 5 is still open on whether SPiER keeps it,
// substitutes, or drops it; until then it is a documentation URL on the
// crisis-resources step below rather than an invented ActivityDefinition for an
// instrument this repo does not carry.


// ─── Step 1 — Screen (Identify Possible Risk) ────────────────

* action[+]
  * id = "screen"
  * title = "Screen for suicide risk"
  * description = "Administer a universal screen that carries a suicidality item, as part of ongoing depression screening."
  * code[+] = SPiERPathwayStage#identify-possible-risk "Identify Possible Risk"
  // The transportability rule, stated on the artifact rather than only in the
  // guide, because a partner reads the artifact.
  * documentation[+].type = #documentation
  * documentation[=].label = "Transportability"
  * documentation[=].display = "This step is satisfied by ANY instrument that feeds the SPiER concept layer: a suicide-risk result on LOINC 93374-7 valued from SPiERSuicideRiskTier, or a screen whose result crosswalks into it (ASQ, PSS-3, SBQ-R, the C-SSRS screener itself). The PHQ-9 named below is the realization SPiER demonstrates end to end, not the requirement."
  * documentation[=].resource = "http://thespierproject.org/fhir/ValueSet/spier-suicide-risk-tier-vs"
  // The diagram shows three parallel entry points feeding one gate. Only the
  // universal screen is a machine-detectable event, so the other two are
  // recorded here as documentation rather than dressed up as `trigger`s that no
  // engine could fire.
  * documentation[+].type = #documentation
  * documentation[=].label = "Entry points"
  * documentation[=].display = "The pathway has three entry points: universal depression screening (this step); suicidal thoughts or behavior identified at ANY point in care; and initial contact with the patient. A clinician entering the pathway on either of the latter two proceeds directly to the assessment step."
  * documentation[=].extension[ClinicianFacing].valueBoolean = true
  * documentation[+].type = #documentation
  * documentation[=].label = "Entry events"
  * documentation[=].display = "The latter two entry points are clinician-initiated and carry no structured triggering event, so they are recorded as protocol rather than encoded as triggers."
  * action[+]
    * id = "administer-phq9"
    * title = "Administer PHQ-9 (demonstrated realization)"
    * description = "Capture a PHQ-9 depression screen and derive its total score and its item-9 result. Item 9 is the suicidality item this pathway gates on."
    * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerPHQ9"


// ─── Step 2 — Positive-screen gate, then Assess (Clarify Risk) ───
//
// The gate and the assessment are ONE action rather than two: "if the screen is
// positive, assess" is a single conditional step, and splitting it would leave
// a gate action with nothing to do and an assess action with no condition.
//
// Two triggers, either of which fires it (moved here from the Clarify Risk stage
// 2026-12-29; until then this step fired on PHQ-9 item 9 alone, though its prose
// said any screen).
//
//   positiveScreenConcept — the rule. Three code filters: every screen's result
//     is translated into SPiERSuicideRiskConcept, with a POS/NEG interpretation
//     and the stage of the screen it came from. The tier is NOT filtered: whether
//     an acute positive ASQ is imminent or high awaits clinical sign-off, but
//     that it is positive does not. The app reads these filters from the compiled
//     plan (packages/core/src/lib/positiveScreenTrigger.ts).
//   phq9Item9Observation — item 9 itself, for a site that records the PHQ-9 and
//     has not run the map. Its threshold is an integer, which no code filter can
//     express, so the condition carries it. A site that does both fires twice for
//     one PHQ-9; the step is the same step.
//
// The condition repeats the rule because an action with none applies to every
// patient whenever a plan is applied without an event. It reads the LATEST
// screen; where screens share a time, any positive one counts.
//
//
// Q9 ≥ 1 rather than > 0 spelled with a threshold: the spec doc's Notes record
// the diagram's own definition — "Negative response to PHQ-9, Q9 is defined as a
// score of 0. Positive is defined as score of 1-3."

* action[+]
  * id = "assess-risk"
  * title = "Assess suicide risk after a positive screen"
  * description = "When the screen is positive, administer a suicide-risk assessment that yields a harmonized risk tier."
  * code[+] = SPiERPathwayStage#clarify-risk "Clarify Risk"
  * trigger[+]
    * type = #data-added
    * name = "positiveScreenConcept"
    * data[+]
      * type = #Observation
      * profile[+] = "http://thespierproject.org/fhir/StructureDefinition/spier-suicide-risk-concept"
      * codeFilter[+]
        * path = "code"
        * code = http://loinc.org#93374-7
      * codeFilter[+]
        * path = "interpretation"
        * code = http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation#POS
      * codeFilter[+]
        * path = "meta.tag"
        * code = SPiERPathwayStage#identify-possible-risk
  * trigger[+]
    * type = #data-added
    * name = "phq9Item9Observation"
    * data[+]
      * type = #Observation
      * profile[+] = "http://thespierproject.org/fhir/StructureDefinition/spier-phq9-item9"
      * codeFilter[+]
        * path = "code"
        * code = http://loinc.org#44260-8
  * condition[+]
    * kind = #applicability
    * expression.language = #text/fhirpath
    * expression.expression = "(%latestItem9.entry.resource.value.exists() and %latestItem9.entry.resource.value >= 1) or %riskConcepts.entry.resource.where(meta.tag.where(system = 'http://thespierproject.org/fhir/CodeSystem/spier-pathway-stage' and code = 'identify-possible-risk').exists()).where(effective = %riskConcepts.entry.resource.where(meta.tag.where(system = 'http://thespierproject.org/fhir/CodeSystem/spier-pathway-stage' and code = 'identify-possible-risk').exists()).first().effective).interpretation.coding.where(system = 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation' and code = 'POS').exists()"
  * documentation[+].type = #documentation
  * documentation[=].label = "Transportability"
  * documentation[=].display = "The gate is on a POSITIVE SCREEN, not on the PHQ-9. It opens on a harmonized suicide-risk concept with a positive interpretation that came from a screen, whichever instrument was used, and on a PHQ-9 item-9 score of 1 or more recorded without one."
  * documentation[+].type = #documentation
  * documentation[=].label = "Negative screen"
  * documentation[=].display = "A negative screen, such as a PHQ-9 item-9 score of 0, does not open this step. Clinical judgment always overrides a negative screen, and a patient entering on either of the other two entry points reaches this step without a screen at all."
  * documentation[=].extension[ClinicianFacing].valueBoolean = true
  * documentation[+].type = #documentation
  * documentation[=].label = "Negative assessment exits the pathway"
  * documentation[=].display = "A C-SSRS Screener answered NO to every question is a negative assessment: the patient DOES NOT ENTER the suicide-safer care pathway, and none of the tier obligations below apply. No episode is opened."
  * documentation[=].extension[ClinicianFacing].valueBoolean = true
  * action[+]
    * id = "administer-cssrs-screener"
    * title = "Administer the C-SSRS Screener with Triage Points (demonstrated realization)"
    * description = "Capture the 6-item Columbia Suicide Severity Rating Scale Screener with Triage Points, the variant whose published triage colouring assigns each item to a risk level, and derive the harmonized suicide-risk tier from it."
    * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerCSSRSScreener"
    // Naming the variant explicitly is not pedantry: the C-SSRS ships in several
    // forms and only the Screener WITH TRIAGE POINTS publishes the item→tier
    // assignment this pathway's tiers depend on. The verification of that
    // assignment against the published instrument (CMS 2008 + Columbia 2026) is
    // in docs/reference/suicide-safer-care-pathway-spec.md, "Published-instrument
    // verification (Phase 1b)".
    * documentation[+].type = #documentation
    * documentation[=].label = "Instrument variant"
    * documentation[=].display = "C-SSRS Screener with Triage Points. The triage points are the published item-to-risk-level assignment; a C-SSRS variant without them does not by itself yield the tier this pathway branches on."
    * documentation[=].extension[ClinicianFacing].valueBoolean = true


// ─── Step 3 — The tier branch (Define the Risk Picture) ──────
//
// One group per tier, each gated the way SPiERReassessmentSchedule gates its
// cadences: on the episode's `currentRiskTier` extension, which is the
// denormalized cache of the latest LOINC 93374-7 concept Observation. Same
// expression shape, same system, so a CDS engine that can evaluate one can
// evaluate the other.
//
// low / moderate / high / imminent. `imminent` is provisional and goes beyond the
// source diagram; `no-risk` is out, and `historical` does not exist as a tier at
// all. See the header.
//
// ⚠️ The three obligations every tier repeats — crisis resources, the safety
// plan, the reassessment — carry IDENTICAL title, description and documentation
// in every tier group, on purpose. Both apps draw this branch as one
// obligation × tier table (PathwayView.tsx) and span a row across the tiers
// whose cells agree, which is how the source diagram draws it; a tier-specific
// sentence splits that row into two cells. That is a legitimate rendering when
// it is meant, and packages/core/src/lib/pathwayMatrix.test.ts pins today's
// state so a divergence is a decision rather than a drift. Say a thing once
// and repeat it verbatim, or say it on the tier group's own documentation.
//
// ⚠️ `documentation[=].display` is PUBLISHED prose — a partner reads it in the
// IG and both apps render it. It names the clinical claim and nothing about
// this repo: no gate, script, file or doc path (adoption-guide UX audit §1.3,
// 2026-09-20). The `//` comments in this file are the place for those.

* action[+]
  * id = "tier-branch"
  * title = "Apply the obligations for the patient's current risk tier"
  * description = "The harmonized risk tier determines what the patient is owed. Each tier group below is gated on the episode's current tier; the obligations inside it are the diagram's per-tier rows."
  * code[+] = SPiERPathwayStage#define-risk-picture "Define the Risk Picture"
  * documentation[+].type = #documentation
  * documentation[=].label = "Instrument-agnostic branch"
  * documentation[=].display = "The branch reads the harmonized tier, never an instrument's native result. Any instrument with a published crosswalk into SPiERSuicideRiskTier lands the patient in the same group and therefore owes the same obligations."
  * documentation[=].resource = "http://thespierproject.org/fhir/ValueSet/spier-suicide-risk-tier-vs"

  // ── Low ──
  * action[+]
    * id = "tier-low"
    * title = "Low risk"
    * description = "Obligations for a patient whose current suicide-risk tier is low."
    * insert TierBranch(low, "Low risk")
    * action[+]
      * id = "low-share-crisis-resources"
      * title = "Share patient-facing crisis resources"
      * description = "Provide the patient with crisis resources and record what was shared."
      * code[+] = SPiERPathwayStage#document-safety-actions "Document Safety Actions"
      * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/ShareCrisisResources"
      * documentation[+].type = #documentation
      * documentation[=].label = "Every tier"
      * documentation[=].display = "Crisis resources are owed at EVERY tier. The diagram states this as one row spanning all of them. Kept a standalone, composable step so a future non-suicide care path can include the same segment unchanged."
      * documentation[+].type = #documentation
      * documentation[=].label = "Emotional Fire Safety Plan"
      * documentation[=].url = "https://www.nowmattersnow.org/wp-content/uploads/2018/10/0.-NowMattersNow.org-Safety-Plan-Website-Version.pdf"
      * documentation[=].display = "The NowMattersNow Emotional Fire Safety Plan is offered at every tier, alongside the Stanley-Brown plan from the moderate tier upward."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true
      * documentation[+].type = #documentation
      * documentation[=].display = "The source diagram names it at every tier. It is third-party patient-education material, not a SPiER instrument, so it is referenced here as documentation rather than modeled as an activity."
    * action[+]
      * id = "low-reassessment"
      * title = "Reassess on the published cadence for this tier"
      * description = "The next reassessment is due on the interval the SPiER Reassessment Schedule publishes for this tier. This pathway references that schedule; it does not restate the interval."
      * code[+] = SPiERPathwayStage#track-risk-over-time "Track Risk Over Time"
      * definitionCanonical = "http://thespierproject.org/fhir/PlanDefinition/SPiERReassessmentSchedule"
      * documentation[+].type = #documentation
      * documentation[=].label = "One home for the cadence"
      * documentation[=].display = "The per-tier interval is published once, in PlanDefinition/SPiERReassessmentSchedule, and this pathway references it rather than restating it, so the two can never disagree about when a reassessment is due."
      * documentation[+].type = #documentation
      * documentation[=].label = "Clinical judgment"
      * documentation[=].display = "Reassess more frequently when clinical judgment dictates."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true

  // ── Moderate ──
  * action[+]
    * id = "tier-moderate"
    * title = "Moderate risk"
    * description = "Obligations for a patient whose current suicide-risk tier is moderate. Adds collaborative safety planning to the low-tier obligations."
    * insert TierBranch(moderate, "Moderate risk")
    * action[+]
      * id = "moderate-share-crisis-resources"
      * title = "Share patient-facing crisis resources"
      * description = "Provide the patient with crisis resources and record what was shared."
      * code[+] = SPiERPathwayStage#document-safety-actions "Document Safety Actions"
      * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/ShareCrisisResources"
      * documentation[+].type = #documentation
      * documentation[=].label = "Every tier"
      * documentation[=].display = "Crisis resources are owed at EVERY tier. The diagram states this as one row spanning all of them. Kept a standalone, composable step so a future non-suicide care path can include the same segment unchanged."
      * documentation[+].type = #documentation
      * documentation[=].label = "Emotional Fire Safety Plan"
      * documentation[=].url = "https://www.nowmattersnow.org/wp-content/uploads/2018/10/0.-NowMattersNow.org-Safety-Plan-Website-Version.pdf"
      * documentation[=].display = "The NowMattersNow Emotional Fire Safety Plan is offered at every tier, alongside the Stanley-Brown plan from the moderate tier upward."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true
      * documentation[+].type = #documentation
      * documentation[=].display = "The source diagram names it at every tier. It is third-party patient-education material, not a SPiER instrument, so it is referenced here as documentation rather than modeled as an activity."
    * action[+]
      * id = "moderate-safety-plan"
      * title = "Complete a collaborative safety plan"
      * description = "Complete a Stanley-Brown Safety Plan with the patient, and record it as their safety plan."
      * code[+] = SPiERPathwayStage#document-safety-actions "Document Safety Actions"
      * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerStanleyBrown"
      * documentation[+].type = #documentation
      * documentation[=].label = "Review at each contact"
      * documentation[=].display = "The plan is not a one-time artifact: review it at EACH contact and modify as needed."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true
      * documentation[+].type = #documentation
      * documentation[=].display = "The source diagram attaches this instruction to the moderate and high tiers together."
    * action[+]
      * id = "moderate-reassessment"
      * title = "Reassess on the published cadence for this tier"
      * description = "The next reassessment is due on the interval the SPiER Reassessment Schedule publishes for this tier. This pathway references that schedule; it does not restate the interval."
      * code[+] = SPiERPathwayStage#track-risk-over-time "Track Risk Over Time"
      * definitionCanonical = "http://thespierproject.org/fhir/PlanDefinition/SPiERReassessmentSchedule"
      * documentation[+].type = #documentation
      * documentation[=].label = "One home for the cadence"
      * documentation[=].display = "The per-tier interval is published once, in PlanDefinition/SPiERReassessmentSchedule, and this pathway references it rather than restating it, so the two can never disagree about when a reassessment is due."
      * documentation[+].type = #documentation
      * documentation[=].label = "Clinical judgment"
      * documentation[=].display = "Reassess more frequently when clinical judgment dictates."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true

  // ── High ──
  * action[+]
    * id = "tier-high"
    * title = "High risk"
    * description = "Obligations for a patient whose current suicide-risk tier is high. Adds the diagram's high-risk-only protocol to the moderate-tier obligations."
    * insert TierBranch(high, "High risk")
    * action[+]
      * id = "high-share-crisis-resources"
      * title = "Share patient-facing crisis resources"
      * description = "Provide the patient with crisis resources and record what was shared."
      * code[+] = SPiERPathwayStage#document-safety-actions "Document Safety Actions"
      * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/ShareCrisisResources"
      * documentation[+].type = #documentation
      * documentation[=].label = "Every tier"
      * documentation[=].display = "Crisis resources are owed at EVERY tier. The diagram states this as one row spanning all of them. Kept a standalone, composable step so a future non-suicide care path can include the same segment unchanged."
      * documentation[+].type = #documentation
      * documentation[=].label = "Emotional Fire Safety Plan"
      * documentation[=].url = "https://www.nowmattersnow.org/wp-content/uploads/2018/10/0.-NowMattersNow.org-Safety-Plan-Website-Version.pdf"
      * documentation[=].display = "The NowMattersNow Emotional Fire Safety Plan is offered at every tier, alongside the Stanley-Brown plan from the moderate tier upward."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true
      * documentation[+].type = #documentation
      * documentation[=].display = "The source diagram names it at every tier. It is third-party patient-education material, not a SPiER instrument, so it is referenced here as documentation rather than modeled as an activity."
    * action[+]
      * id = "high-safety-plan"
      * title = "Complete a collaborative safety plan"
      * description = "Complete a Stanley-Brown Safety Plan with the patient, and record it as their safety plan."
      * code[+] = SPiERPathwayStage#document-safety-actions "Document Safety Actions"
      * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerStanleyBrown"
      * documentation[+].type = #documentation
      * documentation[=].label = "Review at each contact"
      * documentation[=].display = "The plan is not a one-time artifact: review it at EACH contact and modify as needed."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true
      * documentation[+].type = #documentation
      * documentation[=].display = "The source diagram attaches this instruction to the moderate and high tiers together."
    * action[+]
      * id = "high-reassessment"
      * title = "Reassess on the published cadence for this tier"
      * description = "The next reassessment is due on the interval the SPiER Reassessment Schedule publishes for this tier. This pathway references that schedule; it does not restate the interval."
      * code[+] = SPiERPathwayStage#track-risk-over-time "Track Risk Over Time"
      * definitionCanonical = "http://thespierproject.org/fhir/PlanDefinition/SPiERReassessmentSchedule"
      * documentation[+].type = #documentation
      * documentation[=].label = "One home for the cadence"
      * documentation[=].display = "The per-tier interval is published once, in PlanDefinition/SPiERReassessmentSchedule, and this pathway references it rather than restating it, so the two can never disagree about when a reassessment is due."
      * documentation[+].type = #documentation
      * documentation[=].label = "Clinical judgment"
      * documentation[=].display = "Reassess more frequently when clinical judgment dictates."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true
    // ── High-risk-only protocol ──
    // Three items the diagram prints only in the High column. They are
    // documentation actions with no `definition[x]`: this is the FHIR shape for
    // "the clinician does this and SPiER prompts", and none of the three has an
    // ActivityDefinition behind it today. Wording follows the spec doc's
    // "High-risk extras" section.
    * action[+]
      * id = "high-every-contact-question"
      * title = "Ask the direct question at every contact"
      * description = "At EVERY CONTACT, ask: \"Are you having thoughts of killing yourself right now?\""
      * code[+] = SPiERPathwayStage#track-follow-up "Track Follow-Up"
      * documentation[+].type = #documentation
      * documentation[=].label = "High risk and above"
      * documentation[=].display = "The source diagram prints this at high risk, its top tier."
      * documentation[+].type = #documentation
      * documentation[=].label = "Every contact"
      * documentation[=].display = "Ask it at every contact, regardless of where the reassessment cadence currently sits."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true
    * action[+]
      * id = "high-stat-safety-evaluation"
      * title = "STAT safety evaluation"
      * description = "Conduct a STAT safety evaluation: counsel the patient on lethal means reduction; assess for immediate supports and engage them if possible; and alert the primary care provider and/or the psychiatric provider responsible for the patient's care."
      * code[+] = SPiERPathwayStage#document-safety-actions "Document Safety Actions"
      * documentation[+].type = #documentation
      * documentation[=].label = "High risk and above"
      * documentation[=].display = "The lethal-means part of this evaluation has a modeled activity of its own (ActivityDefinition/ProvideMeansSafetyCounseling) and a Stage-8 Measure; the supports assessment and the provider alert do not, so the step is published as protocol rather than as a definition that would only cover a third of it."
    * action[+]
      * id = "high-missed-appointment-outreach"
      * title = "Missed-appointment outreach protocol"
      * description = "If the patient misses or no-shows a scheduled appointment: call immediately at the time of contact; consider outreach to emergency and safety-plan contacts within the hour; and consult with a supervisor if possible, considering a wellness check."
      * code[+] = SPiERPathwayStage#track-follow-up "Track Follow-Up"
      * documentation[+].type = #documentation
      * documentation[=].label = "High risk and above"
      * documentation[=].display = "The source diagram prints this at high risk, its top tier. Its \"within the hour\" and \"immediately\" language is the diagram's own urgency wording for an outreach attempt, not a reassessment cadence."

  // ── Imminent (provisional — see the header) ──
  // The first action below is the group's own. The rest are the high group's,
  // verbatim, minus the reassessment: the published schedule has no interval for
  // this tier (risk-episode.fsh), and `npm run check:pathway` fails a group that
  // points at a cadence the schedule does not state.
  * action[+]
    * id = "tier-imminent"
    * title = "Imminent risk"
    * description = "Obligations for a patient whose current suicide-risk tier is imminent. Puts an emergency evaluation before the high-tier obligations."
    * insert TierBranch(imminent, "Imminent risk")
    * action[+]
      * id = "imminent-emergency-evaluation"
      * title = "Do not leave the patient alone; get an emergency evaluation now"
      * description = "Arrange an emergency psychiatric evaluation. Outside an emergency department, send the patient to one."
      * code[+] = SPiERPathwayStage#document-safety-actions "Document Safety Actions"
      // The review note sits on the STEP: neither app draws a tier group's own
      // documentation, so on the group it would be published and never read.
      * documentation[+].type = #documentation
      * documentation[=].label = "Awaiting clinical review"
      * documentation[=].display = "The source diagram stops at high risk. SPiER added this tier, using the Brief Suicide Safety Assessment's emergency wording; a clinician has not yet confirmed it."
      * documentation[+].type = #documentation
      * documentation[=].label = "Until"
      * documentation[=].display = "Stays due until a later result records a different level of risk."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true
    * action[+]
      * id = "imminent-share-crisis-resources"
      * title = "Share patient-facing crisis resources"
      * description = "Provide the patient with crisis resources and record what was shared."
      * code[+] = SPiERPathwayStage#document-safety-actions "Document Safety Actions"
      * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/ShareCrisisResources"
      * documentation[+].type = #documentation
      * documentation[=].label = "Every tier"
      * documentation[=].display = "Crisis resources are owed at EVERY tier. The diagram states this as one row spanning all of them. Kept a standalone, composable step so a future non-suicide care path can include the same segment unchanged."
      * documentation[+].type = #documentation
      * documentation[=].label = "Emotional Fire Safety Plan"
      * documentation[=].url = "https://www.nowmattersnow.org/wp-content/uploads/2018/10/0.-NowMattersNow.org-Safety-Plan-Website-Version.pdf"
      * documentation[=].display = "The NowMattersNow Emotional Fire Safety Plan is offered at every tier, alongside the Stanley-Brown plan from the moderate tier upward."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true
      * documentation[+].type = #documentation
      * documentation[=].display = "The source diagram names it at every tier. It is third-party patient-education material, not a SPiER instrument, so it is referenced here as documentation rather than modeled as an activity."
    * action[+]
      * id = "imminent-safety-plan"
      * title = "Complete a collaborative safety plan"
      * description = "Complete a Stanley-Brown Safety Plan with the patient, and record it as their safety plan."
      * code[+] = SPiERPathwayStage#document-safety-actions "Document Safety Actions"
      * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerStanleyBrown"
      * documentation[+].type = #documentation
      * documentation[=].label = "Review at each contact"
      * documentation[=].display = "The plan is not a one-time artifact: review it at EACH contact and modify as needed."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true
      * documentation[+].type = #documentation
      * documentation[=].display = "The source diagram attaches this instruction to the moderate and high tiers together."
    * action[+]
      * id = "imminent-every-contact-question"
      * title = "Ask the direct question at every contact"
      * description = "At EVERY CONTACT, ask: \"Are you having thoughts of killing yourself right now?\""
      * code[+] = SPiERPathwayStage#track-follow-up "Track Follow-Up"
      * documentation[+].type = #documentation
      * documentation[=].label = "High risk and above"
      * documentation[=].display = "The source diagram prints this at high risk, its top tier."
      * documentation[+].type = #documentation
      * documentation[=].label = "Every contact"
      * documentation[=].display = "Ask it at every contact, regardless of where the reassessment cadence currently sits."
      * documentation[=].extension[ClinicianFacing].valueBoolean = true
    * action[+]
      * id = "imminent-stat-safety-evaluation"
      * title = "STAT safety evaluation"
      * description = "Conduct a STAT safety evaluation: counsel the patient on lethal means reduction; assess for immediate supports and engage them if possible; and alert the primary care provider and/or the psychiatric provider responsible for the patient's care."
      * code[+] = SPiERPathwayStage#document-safety-actions "Document Safety Actions"
      * documentation[+].type = #documentation
      * documentation[=].label = "High risk and above"
      * documentation[=].display = "The lethal-means part of this evaluation has a modeled activity of its own (ActivityDefinition/ProvideMeansSafetyCounseling) and a Stage-8 Measure; the supports assessment and the provider alert do not, so the step is published as protocol rather than as a definition that would only cover a third of it."
    * action[+]
      * id = "imminent-missed-appointment-outreach"
      * title = "Missed-appointment outreach protocol"
      * description = "If the patient misses or no-shows a scheduled appointment: call immediately at the time of contact; consider outreach to emergency and safety-plan contacts within the hour; and consult with a supervisor if possible, considering a wellness check."
      * code[+] = SPiERPathwayStage#track-follow-up "Track Follow-Up"
      * documentation[+].type = #documentation
      * documentation[=].label = "High risk and above"
      * documentation[=].display = "The source diagram prints this at high risk, its top tier. Its \"within the hour\" and \"immediately\" language is the diagram's own urgency wording for an outreach attempt, not a reassessment cadence."

// ─── Step 4 — Clinician guidance (documentation only) ────────
//
// No `definition[x]` on either action below, deliberately. Decision 5 of the
// plan: SPiER NEVER writes a diagnosis code. suicide-related-conditions.fsh
// states the same rule from the terminology side — a screen never becomes a
// Condition, because a problem-list entry is a clinician's assertion and a
// screen is a signal that one may be warranted. So the pathway prompts; the
// clinician decides and records.

* action[+]
  * id = "clinician-guidance"
  * title = "Clinician guidance"
  * description = "Steps the pathway prompts and a clinician performs. SPiER records nothing on the patient's behalf here."
  * code[+] = SPiERPathwayStage#define-risk-picture "Define the Risk Picture"
  * action[+]
    * id = "problem-list-entry"
    * title = "Consider a suicide-related problem-list entry"
    * description = "Where clinically warranted, add a suicide-related finding to the patient's problem list. SPiER surfaces the verified coding; the assertion is the clinician's."
    // The clinician's half names the entries and the billing codes; the SNOMED
    // CT ids are the implementer's. The CDS problem-list card follows the same
    // marker: its `detail` (shown to a clinician by every host) carries the
    // marked notes, and the unmarked ones travel in the card's extension, so a
    // host's code still receives the ids (problemListCard.ts).
    * documentation[+].type = #documentation
    * documentation[=].label = "Usual entries"
    * documentation[=].display = "For a patient on this pathway the usual problem-list entries are \"Suicidal thoughts\" or \"At increased risk for suicide\"."
    * documentation[=].extension[ClinicianFacing].valueBoolean = true
    * documentation[+].type = #documentation
    * documentation[=].label = "SNOMED CT is primary"
    * documentation[=].display = "US problem lists store SNOMED CT, so the primary coding comes from the SPiER Suicide-Related Problem value set, every member of which was verified against the publishing authority. \"Suicidal thoughts\" is SNOMED CT 6471006 and \"At increased risk for suicide\" is SNOMED CT 225444004."
    * documentation[=].resource = "http://thespierproject.org/fhir/ValueSet/spier-suicide-related-problem-vs"
    // ⚠️ ICD-10-CM literals. NO GATE CHECKS THESE — the nightly terminology
    // check covers LOINC, SNOMED and terminology.hl7.org only — so the
    // verification record IS the control. Every code below is verified in
    // docs/reference/suicide-safer-care-pathway-spec.md, "ICD-10 correction
    // (Phase 1d)", which cites the slide-13 verification table in
    // docs/reference/suicide-care-dashboard-spec.md.
    //
    // The source diagram states Z91.82 for the historical row. Z91.82 is NOT
    // suicide-related — it is *personal history of military deployment*, the
    // #220 failure mode in ICD-10 — and the same error appears on slide 13 of
    // the Suicide Care Dashboard deck, which is how both documents were shown
    // to share one upstream source. NO SPiER ARTIFACT, PAGE OR CARD MAY EVER
    // SHOW Z91.82. The corrected pair is Z91.51 / Z91.52; bare Z91.5 is a valid
    // category but not billable at that specificity.
    //
    // What to track with instead is on care-pathway.md, "SPiER never writes a
    // diagnosis code": the guide's protocol page renders every note here and
    // is at its word budget.
    * documentation[+].type = #documentation
    // Split at the sentence boundary (the rule for a note with two readers):
    // the codes are the clinician's — a billing code is a word a clinician
    // meets, unlike a SNOMED CT id — and the verification claim is the
    // implementer's.
    * documentation[=].label = "ICD-10-CM crosswalk (billing)"
    * documentation[=].display = "R45.851 (Suicidal ideations) for documented ideation, not a screen alone; T14.91XA (Suicide attempt, initial encounter) for a current attempt; Z91.51 (Personal history of suicidal behavior) or Z91.52 (Personal history of nonsuicidal self-harm) for history."
    * documentation[=].extension[ClinicianFacing].valueBoolean = true
    * documentation[+].type = #documentation
    * documentation[=].label = "ICD-10-CM verification"
    * documentation[=].display = "Verified; SPiER never writes them. Not for tracking active care or risk."
  * action[+]
    * id = "contact-frequency"
    * title = "Maintain the tier's frequency of patient contact"
    * description = "The pathway obliges a minimum frequency of patient contact that varies by risk tier, stated by the source diagram separately from the reassessment cadence."
    * code[+] = SPiERPathwayStage#track-follow-up "Track Follow-Up"
    // Prose, and deliberately no numbers — see the header. The diagram's contact
    // frequencies coincide with the reassessment cadence at moderate and high
    // but not at low, so they are either the same rule stated twice or two
    // rules that happen to agree. Publishing them here would settle that by
    // accident and put a fourth copy of an interval into the repo.
    * documentation[+].type = #documentation
    * documentation[=].label = "Not yet encoded as an interval"
    * documentation[=].display = "The source diagram states a per-tier contact frequency as a row of its own, distinct from the reassessment cadence, with values that coincide at the higher tiers and diverge at the lower ones. Whether that is one rule or two is an open clinical question, so this pathway publishes the obligation without an interval rather than settle that question by accident. The one cadence SPiER does publish is the reassessment schedule, PlanDefinition/SPiERReassessmentSchedule, which each tier group above references rather than restates."


// ─── Step 5 — Caring contacts after a care transition (#628) ─
//
// ⚠️ NOT FROM THE SOURCE DIAGRAM, and the one step in this file that is not.
// The header's rule is that every claim traces to the diagram's transcription;
// the diagram has no post-transition row. This step comes from the Suicide
// Safer Care stage tiles (Stage 6, Track Follow-Up: caring contacts, with an
// opt-out) and the emergency-department setting pathway's "follow up after
// discharge with caring contacts", and was added on 2026-10-12 so the chart is
// told when a contact is due — the evaluator reads only this protocol. It says
// so on the artifact, and it is held for clinical review with the rest.
//
// Same shape as the reassessment: the step references the schedule by
// `definitionCanonical` and states no offset (check:pathway rule c). It is
// triggered by the transition record rather than gated on a tier, because
// caring contacts follow a transition whatever the tier was.

* action[+]
  * id = "after-transition"
  * title = "After a care transition"
  * description = "Follows a care transition at every risk tier."
  * code[+] = SPiERPathwayStage#track-follow-up "Track Follow-Up"
  * trigger[+]
    * type = #data-added
    * name = "careTransition"
    * data[+]
      * type = #Communication
      * profile[+] = "http://thespierproject.org/fhir/StructureDefinition/spier-safety-handoff"
    * data[+]
      * type = #DocumentReference
      * profile[+] = "http://thespierproject.org/fhir/StructureDefinition/spier-discharge-safety-packet"
  * documentation[+].type = #documentation
  * documentation[=].label = "Source"
  * documentation[=].display = "Not on the source diagram: from the Suicide Safer Care Track Follow-Up stage. A draft awaiting clinical review."
  * action[+]
    * id = "send-caring-contacts"
    * title = "Send caring contacts on the published schedule"
    * code[+] = SPiERPathwayStage#track-follow-up "Track Follow-Up"
    * description = "Brief, non-demanding supportive messages."
    * definitionCanonical = "http://thespierproject.org/fhir/PlanDefinition/SPiERCaringContactSchedule"
    * documentation[+].type = #documentation
    * documentation[=].label = "Opt-out"
    * documentation[=].display = "If the patient opts out, send no more. The adherence measure excludes them rather than counting a miss."
    * documentation[=].extension[ClinicianFacing].valueBoolean = true


// ─── Which notes a clinician is shown ────────────────────────
//
// A note on a step is written for one of two readers. The clinician carrying
// out the step needs what to do and what to know to do it; the implementer
// needs why the artifact is shaped this way, how a site satisfies a step, and
// the codes behind a guidance prompt. Until 2026-10-09 nothing on a note said
// which, so the clinician's view of this protocol showed every note — modelling
// rationale, LOINC and SNOMED codes, profile names — to a clinician mid-visit.
//
// The marker is opt-IN: a note is clinician-facing only when it says so, so a
// note added later reaches the clinician's view only by a decision. A note that
// mixed the two readers was split at a sentence boundary rather than marked
// either way. FHIR R4's RelatedArtifact.type cannot carry this: `justification`
// fits the rationale notes, but the problem-list codes are documentation for a
// coder, not a justification, and are still not for the clinician's view.

Extension: ClinicianFacing
Id: clinician-facing
Title: "Clinician-Facing"
Description: "On a note a protocol attaches to a step: true when the note is written for the clinician carrying out the step: what to do, or what to know in order to do it. A note without it is written for the implementer: why the protocol is shaped as it is, how a site satisfies a step, or the codes behind a guidance prompt. A view of the protocol shown to a clinician shows only the notes marked true."
* ^status = #draft
* ^experimental = true
* ^context[+].type = #element
* ^context[=].expression = "RelatedArtifact"
* value[x] only boolean
