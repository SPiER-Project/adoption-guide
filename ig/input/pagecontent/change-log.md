What changed in this guide that could affect an implementation, newest first.
Wording and layout changes are left out.

### How versions work {#versions}

This is a continuous build. **The version stays `0.1.0` while the content
changes**, and every form and artifact carries that same version. The number
alone does not say what you built against, and
there is no numbered release to pin yet. If you implement now:

1. Download [package.tgz](package.tgz), keep that copy, and record the date you
   downloaded it. Validate against your copy, not against this site.
2. Before you take a newer copy, read the entries below dated after yours.
3. When you report a problem, give the date of your copy.

Once SPiER publishes a numbered release, each entry will name the release it
belongs to.

The entries start in September 2026. The full history is in the
[repository](https://github.com/SPiER-Project/adoption-guide/commits/main/ig).

### December 2026

| Date | What changed | What to do |
|---|---|---|
| 2026-12-30 | The maps from an instrument's result to the shared risk tier are removed: five ConceptMaps (ASQ, BSSA, C-SSRS, CAMS, PSS-3) and four StructureMaps (ASQ, C-SSRS, PHQ-9 item 9, SBQ-R). None had clinical sign-off. The [tier](CodeSystem-spier-suicide-risk-tier.html), the [risk concept](StructureDefinition-spier-suicide-risk-concept.html) and everything that reads them stay. | **Breaking.** Remove any reference to these nine maps, and [set your own translation](harmonization-and-limitations.html#harmonization-status) under clinical review. |
| 2026-12-30 | Thirteen value sets that nothing in this guide used are removed: `asq-result-positive`, `pss3-result-positive`, `pss3-attempt-recency-vs`, `bssa-disposition-elevated`, `bssa-symptom-vs`, `safet-risk-factor-vs`, `safet-protective-factor-vs`, `cssrs-interval-item`, `cams-ssf-overall-risk`, `yes-no`, `spier-concept-domain-vs`, `spier-consent-category-vs` and `spier-measure-group-vs`. The code systems they drew from stay. | **Breaking.** Remove any binding to these value sets. |
| 2026-12-30 | The `coding-verification-status` extension is removed, with its code system and value set. It was an authoring note on codes in eight forms and templates. No question, answer or code changed. | **Breaking** only if your software reads the extension. |
| 2026-12-29 | The [emergency department](PlanDefinition-SPiEREDSuicideCarePathway.html) and [inpatient](PlanDefinition-SPiERInpatientSuicideCarePathway.html) pathways now say which patients each step is for. Before, no step had a condition, so software applying them would have ordered every step, including admission, for every patient. | Replace any copy of these two pathways. Declare the variables their conditions use. |
| 2026-12-29 | `MaintainRiskRegistry` is removed: a work queue is a product feature that stores nothing. Quick Starts now lists the [reads behind one](quick-starts.html#active-care). The removed activity said one query supplied every column, which was wrong. | **Breaking.** Remove any reference to this canonical. |
| 2026-12-29 | A [Safety Task](StructureDefinition-spier-safety-task.html) is overdue only while it is open. The earlier rule also counted cancelled, rejected and failed tasks. The four activities that create one now name its profile, and three name its code. | Correct your overdue check if you copied the earlier rule. |
| 2026-12-29 | The [pathway](PlanDefinition-SPiERSuicideSaferCarePathway.html)'s assessment step starts on any positive screen, read from the risk concept. Before, it started only on PHQ-9 item 9. The [Clarify Risk stage](PlanDefinition-SPiERClarifyRiskStage.html) no longer has triggers, and `TriggerSuicideRiskWorkflow` is removed. | **Breaking.** Read the triggers from the pathway, and declare its new `riskConcepts` variable if you copied its condition. |
| 2026-12-29 | The eight stage PlanDefinitions, such as [Identify Possible Risk](PlanDefinition-SPiERIdentifyPossibleRiskStage.html), now say they are menus: each activity carries `requiredBehavior` `could`. Before, nothing in the data said the activities were optional. Titles and descriptions changed to match. | Offer the activities in a stage; do not order them all. |
| 2026-12-29 | Three activities are removed: `AdministerCARSS`, which SPiER has no permission to publish, and `ProvideReportingDashboard` and `ExportSuicideSaferCareData`, which are product features. [Measures](measurement.html) still says what a dashboard reads and what an export contains. | **Breaking.** Remove any reference to these three canonicals. |
| 2026-12-29 | The five CAMS forms and their activities say who needs a license: SPiER's CAMS license does not extend to adopters. The package description now says CC0 does not cover the instruments. | Obtain your own license from CAMS-care before you use a CAMS form. |
| 2026-12-23 | The role [CapabilityStatements](conformance.html#searching) list search parameters, and add search for forms, conditions, care plans and flags where a role lacked it. The [HIE Intermediary](CapabilityStatement-hie-intermediary.html) also accepts conditions and care plans, as its rules already said. | Check that your server supports each parameter marked `SHALL`. |
| 2026-12-23 | Results, safety plans and completed acts can be [corrected](conformance.html#correcting) and still conform. Before, each profile allowed one status only. | Accept the added statuses, and do not act on retracted records. |
| 2026-12-23 | The [pathway](PlanDefinition-SPiERSuicideSaferCarePathway.html), [reassessment schedule](PlanDefinition-SPiERReassessmentSchedule.html) and [Clarify Risk stage](PlanDefinition-SPiERClarifyRiskStage.html) declare the variables their conditions read. Before, `%episode` and `%phq9Item9Observation` were never defined. | Replace copied conditions, and remove any binding you made for the old names. |
| 2026-12-23 | [Quick Starts](quick-starts.html) no longer searches `Flag` by `category`, which R4 does not define. | Search flags by `patient`. |
| 2026-12-23 | The [current risk tier](StructureDefinition-episode-current-risk-tier.html) has a rule for ties: when the most recent risk levels share a time and differ, the highest is current. | Check how your system picks the current tier when timestamps are identical. |
| 2026-12-22 | [Risk Reassessment On Time](Measure-SPiERReassessmentOnTime.html) counts assessments recorded at the same time as one. If they record different tiers, the highest sets the interval. Before, the result could depend on the order a server listed them. | Recompute this measure if your data holds risk levels with identical timestamps. |
| 2026-12-22 | The four maps from an instrument result to the [risk concept](StructureDefinition-spier-suicide-risk-concept.html) are fixed. The ASQ and C-SSRS maps failed when run. The PHQ-9 and SBQ-R maps failed or left `derivedFrom` empty, depending on the mapping engine. No tier assignment changed. | Replace your copies of the maps, and rerun them for any risk concept with an empty `derivedFrom`. Filter out retracted results first: the maps do not. |
| 2026-12-22 | References between artifacts no longer pin a version. The old ones named versions that were never published. | Remove any version suffix (such as `1.0.0` after a vertical bar) you copied from a SPiER canonical. |
| 2026-12-22 | The [pathway](PlanDefinition-SPiERSuicideSaferCarePathway.html)'s billing guidance adds ICD-10-CM `T14.91XA` for a current suicide attempt, and says `R45.851` needs documented ideation, not a screen alone. [Care Pathway](care-pathway.html) says why these codes are not a tracking record. | Check any problem-list prompt built from this guidance. |
| 2026-12-22 | The pathway has a group for the imminent tier. Its first step is an emergency evaluation. Provisional until a clinician confirms it. | If you treated imminent as high, use the new group. |
| 2026-12-22 | The [measures](measurement.html) no longer count retracted records, such as a form entered in error. | Recompute results if your data holds retracted records. |
| 2026-12-01 | The [Stanley-Brown Safety Plan](Questionnaire-StanleyBrownSafetyPlan.html) is rebuilt on the authors' current form: six steps instead of seven, one repeating group per numbered line, and a CarePlan with six activities to match. | **Breaking.** Remap stored responses and any form that uses the old items. |

### November 2026

| Date | What changed | What to do |
|---|---|---|
| 2026-11-23 | [PSS-3](Questionnaire-PSS-3.html) and [PSS-Full](Questionnaire-PSS-Full.html) word their items as the published screener does. PSS-Full adds "unable to complete" and "refused" answers. Their licensing status changed from public domain to unknown. | Reload both forms, and check licensing before you deploy them. |
| 2026-11-23 | Each system role states a minimum, and the CapabilityStatements mark each entry `SHALL`, `SHOULD` or `MAY`. | Check your role on [Conformance](conformance.html). |
| 2026-11-02 | Profiles of resource types that US Core profiles now have US Core parents. | Validate your instances again: US Core's rules now apply to them. |

### October 2026

| Date | What changed | What to do |
|---|---|---|
| 2026-10-13 | The maps that derive the [risk concept](StructureDefinition-spier-suicide-risk-concept.html) carry over the source result's `performer`. | Rerun the maps if you use them. |
| 2026-10-12 | Dependencies moved: US Core 6.1.0 to 9.0.0, and SDC 3.0.0 to 4.0.0. | Load the new packages in your tooling. |
| 2026-10-12 | New [caring contact schedule](PlanDefinition-SPiERCaringContactSchedule.html) after a care transition, pending clinical review. | Optional. |
| 2026-10-09 | New draft pathways for the [emergency department](PlanDefinition-SPiEREDSuicideCarePathway.html) and [inpatient](PlanDefinition-SPiERInpatientSuicideCarePathway.html) settings. | Optional. |
| 2026-10-08 | The Clarify Risk stage starts on any positive screen, read from the risk concept, not only on the ASQ, PSS-3 and PHQ-9 item 9. | If you listed triggers per instrument, add the general one. |

### September 2026

| Date | What changed | What to do |
|---|---|---|
| 2026-09-22 | Computed items (the C-SSRS risk levels, and the PHQ-9 and SBQ-R totals) are marked hidden in the Questionnaires. They still appear in the response. | Check that your form filler honors `questionnaire-hidden`. |
| 2026-09-16 | The Questionnaires are published in this guide, and four CAMS Questionnaire ids changed to match their canonical URLs. | Look the CAMS forms up by canonical URL. |
| 2026-09-08 | The [ASQ](Questionnaire-ASQ-Screening-Tool.html) uses LOINC's published panel and item codes. The local `asq-item`, `asq-panel` and `asq-attempt-recency` code systems were deleted. | **Breaking.** Replace the local codes with the LOINC ones. |
| 2026-09-01 | C-SSRS risk levels follow the published triage points: item 4 is now high (it was moderate), and lifetime-only behavior on the Screener is now moderate (it was high). | **Breaking.** Recompute stored C-SSRS risk levels. |
