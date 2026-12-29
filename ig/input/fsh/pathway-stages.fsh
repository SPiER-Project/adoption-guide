// SPiER Pathway PlanDefinitions
//
// One file per pathway stage's PlanDefinition. Each PD carries a `useContext`
// pointing at the corresponding SPiERPathwayStage code, and groups together
// the ActivityDefinitions (referenced via definitionCanonical) and triggers
// that compose that stage.
//
// Previously these PDs lived inside the tool FSH files that defined their
// flagship ActivityDefinition (e.g. the Identify stage PD in asq.fsh). They
// were consolidated here so each tool file declares only tool artifacts and
// the pathway assembly happens in one place. (See docs/plans/archive/repo-audit.md §2.)
//
// Each stage is a MENU, and says so in the data: every action that names an
// activity carries `requiredBehavior = #could`. Without it the plan is silent on
// whether an engine applying Stage 1 should offer five screens or order all
// five. The course of care, with its order and its gates, is
// suicide-safer-care-pathway.fsh. A new activity needs the same line;
// tests/igConformance.test.ts fails one without it.
//
// Stage structure follows the SSC-mapped Salesforce stage tiles (see
// docs/reference/ssc-stage-tiles-question-set.md): eight tiles, each with a
// defined tool/functionality list. Three tile entries are not here: CARS-S
// (SPiER has no permission to publish it), and the reporting dashboard and data
// export, which are product features with nothing to exchange. Tools without
// full FHIR modelling use the minimal placeholder ActivityDefinitions in
// pathway-tool-placeholders.fsh.


// ─── Stage 1: Identify Possible Risk ─────────────────────────
// First pathway stage with ASQ as the flagship action. Other identification
// tools (PHQ-9 Item 9, SBQ-R, PSS-3) are layered in as additional actions — the
// order here is presentational; sites can enable any subset.
// ⚠️ The C-SSRS Screener is NOT listed here: it is the Clarify Risk stage's
// demonstrated realization (see that stage, and suicide-safer-care-pathway.fsh).

Instance: SPiERIdentifyPossibleRiskStage
InstanceOf: PlanDefinition
Title: "Stage 1 Menu: Identify Possible Risk"
Description: "Stage 1 of 8: find a suicide-risk signal and determine whether more review is needed. ASQ, PHQ-9 Item 9, SBQ-R, PSS-3 and the pediatric C-SSRS are alternatives. This is a menu: a site enables the activities it uses. What a patient is due comes from the Suicide Safer Care Pathway."
Usage: #definition
* purpose = "The C-SSRS Screener with Triage Points belongs to the Clarify Risk stage as the pathway's demonstrated realization of assessing after a positive screen; its result also crosswalks into the concept layer, so a site that leads with it satisfies this stage too."
* url = "http://thespierproject.org/fhir/PlanDefinition/SPiERIdentifyPossibleRiskStage"
* name = "SPiERIdentifyPossibleRiskStage"
* version = "0.1.0"
* title = "Stage 1 Menu: Identify Possible Risk"
* status = #draft
* experimental = true
* type = http://terminology.hl7.org/CodeSystem/plan-definition-type#workflow-definition
* useContext[+].code = http://terminology.hl7.org/CodeSystem/usage-context-type#focus
* useContext[=].valueCodeableConcept = SPiERPathwayStage#identify-possible-risk
* action[+]
  * id = "administer-asq"
  * title = "Administer ASQ"
  * description = "Capture an ASQ screen and derive a disposition Observation."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerASQ"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-asq-result"
* action[+]
  * id = "administer-phq9"
  * title = "Administer PHQ-9 / PHQ-A (Item 9 Trigger)"
  * description = "Capture a PHQ-9 depression screen; Item 9 is the gateway to Clarify Risk."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerPHQ9"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-phq9-total-score"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-phq9-item9"
* action[+]
  * id = "administer-sbqr"
  * title = "Administer SBQ-R"
  * description = "Capture a Suicide Behaviors Questionnaire-Revised; score ≥7 advances to Clarify Risk."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerSBQR"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-sbqr-total-score"
* action[+]
  * id = "administer-pss3"
  * title = "Administer Patient Safety Screener-3 (PSS-3)"
  * description = "Brief universal acute-care suicide screen. Yields a binary result Observation (SPiERPSS3Result); a positive result triggers the Clarify Risk stage."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerPSS3"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-pss3-result"
* action[+]
  * id = "administer-cssrs-pediatric"
  * title = "Administer C-SSRS Pediatric / Adolescent Version"
  * description = "Pediatric/adolescent C-SSRS screening. Yields a suicide-risk-level Observation (shared SPiERCSSRSRiskLevel profile)."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerCSSRSPediatric"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-cssrs-risk-level"
// Placeholder tool (see pathway-tool-placeholders.fsh) — catalogued but not yet
// fully FHIR-modelled, so no output profile is declared.
* action[+]
  * id = "trigger-suicide-risk-workflow"
  * title = "Positive Screen Flag / Suicide-Risk Workflow Trigger"
  * description = "Start the suicide-risk workflow after a positive screen. The trigger itself is modelled on the Clarify Risk stage (any positive screen, read off the harmonized risk concept); a chart flag or work-queue entry written for it is not yet modelled."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/TriggerSuicideRiskWorkflow"


// ─── Stage 2: Clarify Risk ───────────────────────────────────
// Triggered by ANY positive screen, read off the harmonized risk concept every
// screen's result translates into (`on-positive-screen`, TL-026). The three
// per-instrument triggers after it stay as worked examples of the same gate in
// each instrument's own vocabulary; they are not the rule, and an engine that
// fires both for one ASQ result does the same thing twice.

Instance: SPiERClarifyRiskStage
InstanceOf: PlanDefinition
Title: "Stage 2 Menu: Clarify Risk"
Description: "Stage 2 of 8: after a suicide-risk signal is identified, capture what is going on clinically and whether further action is needed. The clinical picture covers suicidal thoughts, plan, intent, behavior history, access to means, and risk and protective factors. Triggered by any positive screen: a harmonized suicide-risk concept with a positive interpretation, derived from an Identify Possible Risk screen. This is a menu: a site enables the activities it uses. What a patient is due comes from the Suicide Safer Care Pathway."
Usage: #definition
* purpose = "The fully modelled clarify-risk activities are the C-SSRS Screener with Triage Points, the C-SSRS Full, and the CAMS SSF-5 (Sections A and B, interim re-ratings and the outcome/disposition). The Screener with Triage Points is the Suicide Safer Care Pathway's demonstrated realization of this step."
* insert LatestItem9Variable
* url = "http://thespierproject.org/fhir/PlanDefinition/SPiERClarifyRiskStage"
* name = "SPiERClarifyRiskStage"
* version = "0.1.0"
* title = "Stage 2 Menu: Clarify Risk"
* status = #draft
* experimental = true
* type = http://terminology.hl7.org/CodeSystem/plan-definition-type#workflow-definition
* useContext[+].code = http://terminology.hl7.org/CodeSystem/usage-context-type#focus
* useContext[=].valueCodeableConcept = SPiERPathwayStage#clarify-risk
// The general gate. Three code filters and no FHIRPath, deliberately: every
// screen's result is translated into SPiERSuicideRiskConcept, which carries a
// POS/NEG interpretation and the pathway stage of the screen it came from, so
// "a positive screen" is a statement about three coded elements. The tier
// itself is NOT filtered: whether ASQ acute-positive is imminent or high is
// pending clinical sign-off, but that it is positive is not, so this gate does
// not depend on the unratified rows. The app's own gate reads these filters
// from the compiled PlanDefinition rather than restating them.
* action[+]
  * id = "on-positive-screen"
  * title = "Evaluate Clarify Risk activities after any positive screen"
  * description = "Fires when a harmonized suicide-risk concept is recorded with a positive interpretation and derived from an Identify Possible Risk screen. Every screen whose result translates into the concept layer is covered by this one trigger, including screens with no trigger of their own. A positive concept from a Clarify Risk assessment does not fire it: that is this stage's own output, not a reason to start it. Clinical judgment always overrides a negative screen and reaches this stage without one."
  // ⚠️ No definitionCanonical to TriggerSuicideRiskWorkflow, though this IS
  // that tool's trigger: the catalog derives a tool's stage from which stage
  // PlanDefinition references its ActivityDefinition, last reference winning,
  // so naming it here would silently move TL-026 out of Identify Possible Risk.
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
* action[+]
  * id = "on-asq-positive"
  * title = "Evaluate Clarify Risk activities after a positive ASQ"
  * description = "Fires when an Observation conformant to the SPiER ASQ Result profile is recorded with a value in the ASQ Positive Result ValueSet."
  * trigger[+]
    * type = #data-added
    * name = "asq-positive-result"
    * data[+]
      * type = #Observation
      * profile[+] = "http://thespierproject.org/fhir/StructureDefinition/spier-asq-result"
      * codeFilter[+]
        * path = "code"
        * code = http://loinc.org#93374-7
      * codeFilter[+]
        * path = "value"
        * valueSet = "http://thespierproject.org/fhir/ValueSet/asq-result-positive"
* action[+]
  * id = "on-pss3-positive"
  * title = "Evaluate Clarify Risk activities after a positive PSS-3"
  * description = "Fires when an Observation conformant to the SPiER PSS-3 Result profile is recorded with a value in the PSS-3 Positive Result ValueSet."
  * trigger[+]
    * type = #data-added
    * name = "pss3-positive-result"
    * data[+]
      * type = #Observation
      * profile[+] = "http://thespierproject.org/fhir/StructureDefinition/spier-pss3-result"
      * codeFilter[+]
        * path = "code"
        * code = http://loinc.org#93374-7
      * codeFilter[+]
        * path = "value"
        * valueSet = "http://thespierproject.org/fhir/ValueSet/pss3-result-positive"
* action[+]
  * id = "on-phq9-item9-positive"
  * title = "Evaluate Clarify Risk activities after PHQ-9 Item 9 positive"
  * description = "Fires when a PHQ-9 Item 9 Observation (LOINC 44260-8) is recorded; the action condition further narrows to any positive integer value (1, 2, or 3: any endorsement of thoughts of death or self-harm). Item 9 is integer-typed under spier-phq9-item9, so the threshold is expressed via PlanDefinition.action.condition (FHIRPath) rather than DataRequirement.codeFilter, which only filters coded values."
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
    * expression
      * language = #text/fhirpath
      * expression = "%latestItem9.entry.resource.value.exists() and %latestItem9.entry.resource.value > 0"
// ⚠️ The C-SSRS Screener is a CLARIFY RISK tool, not a screen — moved here from
// the Identify stage on 2026-09-02. PlanDefinition/SPiERSuicideSaferCarePathway
// names AdministerCSSRSScreener as the demonstrated realization of "assess
// suicide risk after a positive screen" (suicide-safer-care-pathway.fsh), and
// the tool catalog derives EVERY tool's stage from which stage PlanDefinition
// references its ActivityDefinition (tools.ts, STAGE_BY_AD_URL). Listed under
// Identify, the PHQ-9 → C-SSRS workflow could not flow: a completed screener
// landed in stage 1, "Clarify Risk" stayed active offering only the full scale,
// and the pathway page and the chart disagreed about what the screener is for.
// Its result still crosswalks into the concept layer, so a site that leads with
// it satisfies the screen step as well (the pathway's Transportability note).
* action[+]
  * id = "administer-cssrs-screener"
  * title = "Administer C-SSRS Screener with Triage Points"
  * description = "Capture the 6-item C-SSRS Screener with Triage Points after a positive screen and derive the harmonized suicide-risk-level Observation the tier branch reads."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerCSSRSScreener"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-cssrs-risk-level"
* action[+]
  * id = "administer-cssrs-full"
  * title = "Administer C-SSRS Full Scale (Lifetime + Recent)"
  * description = "Capture the full C-SSRS (lifetime/recent) to clarify suicide-risk nature, severity, and timing."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerCSSRSFull"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-cssrs-risk-level"
// The CAMS SSF-5 is ONE catalogued tool spanning its session-specific forms
// (First Session Sections A/B, Interim re-ratings, Outcome/Disposition) — do
// not split it into separate stage tools. The session forms remain distinct
// ActivityDefinitions so each keeps its own output contract.
* action[+]
  * id = "administer-cams-section-a"
  * title = "Administer CAMS SSF-5 Section A (Patient Vitals)"
  * description = "Patient-completed CAMS SSF Core Assessment. Produces six SSF Vital Observations."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerCAMSSectionA"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-cams-ssf-vital"
* action[+]
  * id = "administer-cams-section-b"
  * title = "Administer CAMS SSF-5 Section B (Clinician Drivers)"
  * description = "Clinician-completed CAMS driver assessment. Materializes drivers as Condition resources on the problem list."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerCAMSSectionB"
  * output[+]
    * type = #Condition
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-cams-suicide-driver"
* action[+]
  * id = "administer-cams-interim-session"
  * title = "Administer CAMS Interim Session (SSF Re-Rating)"
  * description = "Repeat the CAMS Section A SSF Core Assessment to track risk-level trend across the CAMS episode."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerCAMSInterimSession"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-cams-ssf-vital"
* action[+]
  * id = "administer-cams-outcome-disposition"
  * title = "Administer CAMS SSF-5 Outcome/Disposition (Final Session)"
  * description = "Final CAMS session: re-rate SSF vitals and record the episode disposition. Yields SSF Vital Observations plus a disposition Observation (SPiERCAMSOutcomeDisposition)."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerCAMSOutcomeDisposition"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-cams-ssf-vital"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-cams-outcome-disposition"
// BSSA and C-SSRS Since Last Visit are fully FHIR-modelled (bssa.fsh, cssrs.fsh).
// The remaining placeholder tools below (see pathway-tool-placeholders.fsh) are
// catalogued but not yet fully FHIR-modelled, so no output profile is declared.
* action[+]
  * id = "administer-bssa"
  * title = "Administer NIMH Brief Suicide Safety Assessment (BSSA)"
  * description = "Disposition-oriented assessment after a positive ASQ. Yields a disposition Observation (SPiERBSSADispositionResult) crosswalked to the common suicide-risk tier."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerBSSA"
  // Added 2026-09-17 by the first run of `check:outputs`. BSSA was the ONE
  // launchable recorder in the whole catalogue with no `output` declaration —
  // while the comment three lines above already called it fully FHIR-modelled,
  // this action's own description already named SPiERBSSADispositionResult, and
  // bssa.fsh has published the profile all along. The declaration was simply
  // never written, and until the gate existed nothing compared the prose to the
  // structure.
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-bssa-disposition-result"
* action[+]
  * id = "administer-cssrs-since-last-contact"
  * title = "Administer C-SSRS Since Last Visit / Since Last Contact"
  * description = "Repeat C-SSRS assessment scoped to the interval since the prior contact. Yields a suicide-risk-level Observation (shared SPiERCSSRSRiskLevel profile)."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerCSSRSSinceLastContact"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-cssrs-risk-level"
* action[+]
  * id = "administer-pss-full"
  * title = "Administer Patient Safety Screener / Suicide Risk Screener (Full)"
  * description = "Combined acute-care screen (PSS-3 items) with a site-defined stratification step. Yields a suicide-risk-level Observation (SPiERPSSFullRiskLevel) whose value is a common suicide-risk tier."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerPSSFull"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-pss-full-risk-level"
* action[+]
  * id = "administer-local-risk-assessment"
  * title = "Administer Full Suicide-Risk Assessment / Local Assessment Tool"
  * description = "Site-defined full suicide-risk assessment for EHRs that do not use one of the named tools. Placeholder: no Questionnaire binding yet."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerLocalRiskAssessment"


// ─── Stage 3: Define the Risk Picture ────────────────────────

Instance: SPiERDefineRiskPictureStage
InstanceOf: PlanDefinition
Title: "Stage 3 Menu: Define the Risk Picture"
Description: "Stage 3 of 8 in the suicide-safer care pathway: document the current risk status and the clinical reasoning that guides next steps. The CAMS Therapeutic Worksheet and SAFE-T are the two activities offered. This is a menu: a site enables the activities it uses. What a patient is due comes from the Suicide Safer Care Pathway."
Usage: #definition
* url = "http://thespierproject.org/fhir/PlanDefinition/SPiERDefineRiskPictureStage"
* name = "SPiERDefineRiskPictureStage"
* version = "0.1.0"
* title = "Stage 3 Menu: Define the Risk Picture"
* status = #draft
* experimental = true
* type = http://terminology.hl7.org/CodeSystem/plan-definition-type#workflow-definition
* useContext[+].code = http://terminology.hl7.org/CodeSystem/usage-context-type#focus
* useContext[=].valueCodeableConcept = SPiERPathwayStage#define-risk-picture
* action[+]
  * id = "author-cams-therapeutic-worksheet"
  * title = "Author CAMS Therapeutic Worksheet"
  * description = "Capture the personal narrative, drivers, and crisis working model that inform the patient's risk status and treatment plan."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerCAMSTherapeuticWorksheet"
  * output[+]
    * type = #CarePlan
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-cams-therapeutic-worksheet"
* action[+]
  * id = "administer-safe-t"
  * title = "Administer SAFE-T"
  * description = "Structured clinical formulation and triage. Yields a suicide-risk-level Observation (SPiERSAFETRiskLevel) whose value is a common suicide-risk tier."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerSAFET"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-safet-risk-level"


// ─── Stage 4: Document Safety Actions ────────────────────────

Instance: SPiERDocumentSafetyActionsStage
InstanceOf: PlanDefinition
Title: "Stage 4 Menu: Document Safety Actions"
Description: "Stage 4 of 8 in the suicide-safer care pathway: document concrete actions used to reduce risk and support safety. Stanley-Brown, the CAMS Stabilization Support Plan and the Crisis Response Plan are the safety plans offered; lethal means safety counseling and patient-facing crisis resources complete the stage. This is a menu: a site enables the activities it uses. What a patient is due comes from the Suicide Safer Care Pathway."
Usage: #definition
* url = "http://thespierproject.org/fhir/PlanDefinition/SPiERDocumentSafetyActionsStage"
* name = "SPiERDocumentSafetyActionsStage"
* version = "0.1.0"
* title = "Stage 4 Menu: Document Safety Actions"
* status = #draft
* experimental = true
* type = http://terminology.hl7.org/CodeSystem/plan-definition-type#workflow-definition
* useContext[+].code = http://terminology.hl7.org/CodeSystem/usage-context-type#focus
* useContext[=].valueCodeableConcept = SPiERPathwayStage#document-safety-actions
// The only action in the pathway that declares its transformation. The
// safety plan is captured as a QuestionnaireResponse and has to become a
// CarePlan; until #229 that step existed only as TypeScript in the demo app
// (packages/core/src/lib/carePlanMappers/stanleyBrown.ts), so a partner could read the
// Questionnaire and the CarePlan profile and still not know how one becomes
// the other. `transform` names the StructureMap that says.
* action[+]
  * id = "administer-stanley-brown"
  * title = "Author Stanley-Brown Safety Plan / Safety Planning Intervention"
  * description = "Collaboratively complete a Stanley-Brown Safety Plan with the patient. The completed QuestionnaireResponse is transformed into the safety-plan CarePlan by StanleyBrownQRToCarePlan."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerStanleyBrown"
  // Declared so `transform` is unambiguous: it consumes the QuestionnaireResponse
  // for http://thespierproject.org/fhir/Questionnaire/StanleyBrownSafetyPlan, which the
  // ActivityDefinition names as its depends-on relatedArtifact.
  * input[+]
    * type = #QuestionnaireResponse
  * transform = "http://thespierproject.org/fhir/StructureMap/StanleyBrownQRToCarePlan"
  * output[+]
    * type = #CarePlan
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-stanley-brown-safety-plan"
* action[+]
  * id = "administer-cams-stabilization-plan"
  * title = "Author CAMS Stabilization Support Plan"
  * description = "CAMS-framework alternative to Stanley-Brown: a five-section plan reviewed and updated each session."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AdministerCAMSStabilizationPlan"
  * output[+]
    * type = #CarePlan
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-cams-stabilization-plan"
* action[+]
  * id = "provide-means-safety-counseling"
  * title = "Provide Lethal Means Safety Counseling / Means Safety Actions"
  * description = "Lethal-means reduction counseling (covers named protocols such as CALM). Yields a counseling Procedure (SPiERLethalMeansCounseling) plus per-method means-safety Observations (SPiERMeansSafetyAction)."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/ProvideMeansSafetyCounseling"
  * output[+]
    * type = #Procedure
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-lethal-means-counseling"
  * output[+]
    * type = #Observation
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-means-safety-action"
* action[+]
  * id = "author-crisis-response-plan"
  * title = "Author Crisis Response Plan / Crisis Planning"
  * description = "Crisis Response Plan (Bryan & Rudd): a five-section patient-held plan. Yields a CarePlan (SPiERCrisisResponsePlan); an alternative/complement to Stanley-Brown."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/AuthorCrisisResponsePlan"
  * output[+]
    * type = #CarePlan
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-crisis-response-plan"
* action[+]
  * id = "share-crisis-resources"
  * title = "Share Patient-Facing Crisis Resources / Coping Supports"
  * description = "Document that crisis resources (988, Crisis Text Line, Now Matters Now, safety-plan copy, coping supports) were provided. Yields a stage-tagged Communication (SPiERCrisisResourcesShared)."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/ShareCrisisResources"
  * output[+]
    * type = #Communication
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-crisis-resources-shared"


// ─── Stage 5: Coordinate Handoffs ────────────────────────────

Instance: SPiERCoordinateHandoffsStage
InstanceOf: PlanDefinition
Title: "Stage 5 Menu: Coordinate Handoffs"
Description: "Stage 5 of 8 in the suicide-safer care pathway: transfer essential suicide-safety information, responsibility, and follow-up details across people, settings, and time points. This is a menu: a site enables the activities it uses. What a patient is due comes from the Suicide Safer Care Pathway."
Usage: #definition
* url = "http://thespierproject.org/fhir/PlanDefinition/SPiERCoordinateHandoffsStage"
* name = "SPiERCoordinateHandoffsStage"
* version = "0.1.0"
* title = "Stage 5 Menu: Coordinate Handoffs"
* status = #draft
* experimental = true
* type = http://terminology.hl7.org/CodeSystem/plan-definition-type#workflow-definition
* useContext[+].code = http://terminology.hl7.org/CodeSystem/usage-context-type#focus
* useContext[=].valueCodeableConcept = SPiERPathwayStage#coordinate-handoffs
* action[+]
  * id = "record-transition-checkpoint"
  * title = "Record Suicide-Safety Handoff / Transition Checklist"
  * description = "Pre-discharge transfer of care with suicide-safety information, responsibility, and next steps. Yields a SPiERSafetyHandoff Communication listing what travelled with the patient."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/RecordTransitionCheckpoint"
  * output[+]
    * type = #Communication
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-safety-handoff"
* action[+]
  * id = "generate-discharge-safety-packet"
  * title = "Generate Discharge Safety Packet / Transition Bundle"
  * description = "Assemble the safety plan, crisis resources, risk status, and follow-up details for the patient and receiving provider. Yields a SPiERDischargeSafetyPacket DocumentReference."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/GenerateDischargeSafetyPacket"
  * output[+]
    * type = #DocumentReference
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-discharge-safety-packet"
* action[+]
  * id = "send-referral-handoff"
  * title = "Send Referral / Next Provider Handoff"
  * description = "Warm handoff and accelerated access to follow-up behavioral healthcare. Yields a SPiERSafetyReferral ServiceRequest, trackable past sent through accepted/completed."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/SendRapidReferral"
  * output[+]
    * type = #ServiceRequest
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-safety-referral"
* action[+]
  * id = "schedule-follow-up-appointment"
  * title = "Schedule Next Appointment / Follow-Up Visit"
  * description = "Document or schedule the next follow-up visit before transition or discharge. Yields a SPiERFollowUpAppointment."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/ScheduleFollowUpAppointment"
  * output[+]
    * type = #Appointment
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-follow-up-appointment"
* action[+]
  * id = "record-consent-sharing-status"
  * title = "Record Consent / Information-Sharing Status"
  * description = "Document whether suicide-safety information can be shared with another provider, team, or support person. Yields a SPiERInformationSharingConsent; a patient declining is a deny provision."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/RecordConsentSharingStatus"
  * output[+]
    * type = #Consent
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-information-sharing-consent"


// ─── Stage 6: Track Follow-Up ────────────────────────────────

Instance: SPiERTrackFollowUpStage
InstanceOf: PlanDefinition
Title: "Stage 6 Menu: Track Follow-Up"
Description: "Stage 6 of 8 in the suicide-safer care pathway: track whether outreach and follow-up steps occur after the immediate encounter. This is a menu: a site enables the activities it uses. What a patient is due comes from the Suicide Safer Care Pathway."
Usage: #definition
* url = "http://thespierproject.org/fhir/PlanDefinition/SPiERTrackFollowUpStage"
* name = "SPiERTrackFollowUpStage"
* version = "0.1.0"
* title = "Stage 6 Menu: Track Follow-Up"
* status = #draft
* experimental = true
* type = http://terminology.hl7.org/CodeSystem/plan-definition-type#workflow-definition
* useContext[+].code = http://terminology.hl7.org/CodeSystem/usage-context-type#focus
* useContext[=].valueCodeableConcept = SPiERPathwayStage#track-follow-up
* action[+]
  * id = "record-follow-up-outreach"
  * title = "Record Follow-Up Outreach / Contact Attempts"
  * description = "Document outreach attempts, outcomes, and next attempts after the encounter. Yields a SPiEROutreachAttempt Communication per attempt."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/RecordFollowUpOutreach"
  * output[+]
    * type = #Communication
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-outreach-attempt"
* action[+]
  * id = "send-caring-contact"
  * title = "Send Caring Contact"
  * description = "Non-demanding caring-contact outreach on a schedule or sequence. Yields a SPiERCaringContact Communication."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/SendCaringContact"
  * output[+]
    * type = #Communication
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-caring-contact"
* action[+]
  * id = "track-follow-up-appointment"
  * title = "Track Follow-Up Appointment"
  * description = "Track whether the follow-up appointment occurred (attended, cancelled, no-show, within 7/30 days). Updates the SPiERFollowUpAppointment."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/TrackFollowUpAppointment"
  * output[+]
    * type = #Appointment
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-follow-up-appointment"
* action[+]
  * id = "follow-up-missed-appointment"
  * title = "Follow Up Missed Appointment / No-Show"
  * description = "Identify missed appointments for patients with suicide risk and prompt outreach or escalation. Yields a SPiEROutreachAttempt Communication for the outreach."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/FollowUpMissedAppointment"
  * output[+]
    * type = #Communication
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-outreach-attempt"
* action[+]
  * id = "escalate-follow-up"
  * title = "Run Follow-Up Escalation Workflow"
  * description = "Escalate when follow-up is missed, the patient is unreachable, or a new safety concern emerges. Yields a SPiERSafetyTask coded escalation."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/EscalateFollowUp"
  * output[+]
    * type = #Task
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-safety-task"


// ─── Stage 7: Track Risk Over Time ───────────────────────────

Instance: SPiERTrackRiskOverTimeStage
InstanceOf: PlanDefinition
Title: "Stage 7 Menu: Track Risk Over Time"
Description: "Stage 7 of 8 in the suicide-safer care pathway: keep active suicide-safer care episodes visible, trackable, and escalated when needed. That covers the work queue, episode status, reassessment schedules, open safety actions, and overdue-risk escalation. This is a menu: a site enables the activities it uses. What a patient is due comes from the Suicide Safer Care Pathway."
Usage: #definition
* url = "http://thespierproject.org/fhir/PlanDefinition/SPiERTrackRiskOverTimeStage"
* name = "SPiERTrackRiskOverTimeStage"
* version = "0.1.0"
* title = "Stage 7 Menu: Track Risk Over Time"
* status = #draft
* experimental = true
* type = http://terminology.hl7.org/CodeSystem/plan-definition-type#workflow-definition
* useContext[+].code = http://terminology.hl7.org/CodeSystem/usage-context-type#focus
* useContext[=].valueCodeableConcept = SPiERPathwayStage#track-risk-over-time
// The registry is a QUERY over the other four actions' output (open episodes
// + their tasks), so it deliberately declares no output profile of its own.
* action[+]
  * id = "maintain-risk-registry"
  * title = "Maintain Active Suicide-Safer Care Work Queue"
  * description = "Keep active suicide-risk patients visible in one place with status, owner, and due dates. Produces no resource: it reads open SPiERSuicideRiskEpisode resources and their SPiERSafetyTask children."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/MaintainRiskRegistry"
* action[+]
  * id = "track-risk-episode-status"
  * title = "Track Suicide-Risk Episode / Pathway Status"
  * description = "Track an active suicide-risk episode over time: entry reason, current tier, owner, and closure with reason plus final status. Yields the episode (SPiERSuicideRiskEpisode) and its chart banner (SPiERSuicideRiskFlag). Anchor for the whole stage."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/TrackRiskEpisodeStatus"
  * output[+]
    * type = #EpisodeOfCare
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-suicide-risk-episode"
  * output[+]
    * type = #Flag
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-suicide-risk-flag"
* action[+]
  * id = "schedule-risk-reassessment"
  * title = "Schedule Reassessment / Risk Review"
  * description = "Track when suicide-risk reassessment or review is due and alert when overdue. Yields a SPiERSafetyTask coded reassessment-due; overdue is computed from the task due date."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/ScheduleRiskReassessment"
  * output[+]
    * type = #Task
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-safety-task"
* action[+]
  * id = "track-open-safety-actions"
  * title = "Track Open Safety Actions / Care Gaps"
  * description = "Track open suicide-safety actions and care gaps with owner, due date, and completion. Yields one SPiERSafetyTask per gap, linked to the episode."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/TrackOpenSafetyActions"
  * output[+]
    * type = #Task
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-safety-task"
* action[+]
  * id = "escalate-overdue-risk"
  * title = "Run Risk Escalation / Overdue Workflow"
  * description = "Escalate active cases when key steps are overdue or risk worsens. Yields a SPiERSafetyTask coded escalation, carrying one or more escalation triggers."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/EscalateOverdueRisk"
  * output[+]
    * type = #Task
    * profile = "http://thespierproject.org/fhir/StructureDefinition/spier-safety-task"


// ─── Stage 8: Measure and Share the Data ─────────────────────
// Stage assembly for the Measure and Share the Data tools, fully modelled in
// ig/input/fsh/measure-and-share.fsh.
//
// Only TL-042 declares an output. Sharing is a transport over artifacts that
// already exist, so it produces nothing new to profile; its expected behaviour
// is declared on the role CapabilityStatements. The reporting dashboard
// (TL-043) and data export (TL-044) left the IG on 2026-12-29: they are product
// features, described in the Adoption Guide from
// packages/core/src/data/catalog/productTools.ts.

Instance: SPiERMeasureAndShareStage
InstanceOf: PlanDefinition
Title: "Stage 8 Menu: Measure and Share the Data"
Description: "Stage 8 of 8 in the suicide-safer care pathway: make pathway activity usable for reporting, quality improvement, accountability, and information sharing. The activities are reporting the measures and sharing data outside the EHR. This is a menu: a site enables the activities it uses. What a patient is due comes from the Suicide Safer Care Pathway."
Usage: #definition
* url = "http://thespierproject.org/fhir/PlanDefinition/SPiERMeasureAndShareStage"
* name = "SPiERMeasureAndShareStage"
* version = "0.1.0"
* title = "Stage 8 Menu: Measure and Share the Data"
* status = #draft
* experimental = true
* type = http://terminology.hl7.org/CodeSystem/plan-definition-type#workflow-definition
* useContext[+].code = http://terminology.hl7.org/CodeSystem/usage-context-type#focus
* useContext[=].valueCodeableConcept = SPiERPathwayStage#measure-and-share
* action[+]
  * id = "report-suicide-safer-care-measures"
  * title = "Report Suicide-Safer Care KPIs / Measures"
  * description = "Calculate the eight SPiER suicide-safer care Measures and emit MeasureReports. The eight are screen-to-assessment, risk status documented, safety plan before discharge, lethal means counseling, follow-up timeliness at 48h/7d/30d, caring-contact adherence, referral loop closure, and reassessment on time."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/ReportSuicideSaferCareMeasures"
  * output[+]
    * type = #MeasureReport
* action[+]
  * id = "share-suicide-safer-care-data"
  * title = "Share Data / Interoperability Output"
  * description = "Share suicide-safer care data outside the EHR (HIE, FHIR API, Direct, referral platforms), honoring the sharing restrictions recorded as a SPiERInformationSharingConsent at TL-032. Produces no new resource: the shared payload is the existing profiles."
  * requiredBehavior = #could
  * definitionCanonical = "http://thespierproject.org/fhir/ActivityDefinition/ShareSuicideSaferCareData"
