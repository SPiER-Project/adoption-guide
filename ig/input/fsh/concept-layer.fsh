// Concept Layer — Cross-Instrument Suicide-Risk Harmonization
//
// The instrument-agnostic representation every suicide-risk tool maps INTO, so
// a consumer can act on a result without understanding the instrument that
// produced it. Modelled on the HL7 Gravity Project, built on SDC extraction.
//
// The reader-facing reasoning is PUBLISHED — each block below names the page it
// belongs to. Do not restate any of it here.
//
// ⚠️ The concept rides on the GENERIC LOINC 93374-7, never an instrument item
// code — an instrument code would make the value readable only by something
// that already knows the instrument, which defeats the layer.
//
// ⚠️ EVERY instrument-result → tier crosswalk is a clinical-equivalence claim
// and NONE has SME sign-off. The examples here are illustrative only.


CodeSystem: SPiERSuicideRiskTier
Id: spier-suicide-risk-tier
Title: "SPiER Suicide Risk Tier"
Description: "Instrument-agnostic suicide-risk severity tiers. Every SPiER screening/assessment instrument maps its native result or disposition into exactly this set, so downstream systems consume one common, ordered concept regardless of which tool was administered. Lower-fidelity instruments map to the widest defensible tier (recorded as a 'wider' equivalence in the per-instrument ConceptMap); the layer never fabricates precision the instrument cannot support."
* ^status = #draft
* ^experimental = true
* ^caseSensitive = true
* ^content = #complete

* #no-risk "No risk identified" "Screen negative; no suicidal ideation, behavior, or history endorsed. Clinical judgment can always override a negative screen."
* #low "Low risk" "Minimal indicators; passive ideation without intent, plan, or recent behavior."
* #moderate "Moderate risk" "Suicidal ideation or relevant history endorsed without acute features; brief suicide safety assessment indicated."
* #high "High risk" "Significant active ideation, intent, or recent behavior; full safety evaluation indicated."
* #imminent "Imminent risk" "Active suicidal ideation right now, or intent/plan with means; STAT/urgent safety evaluation required and the patient should not be left alone."

// SAFE-T has the clinician ASSIGN a tier, so its answerOptions restate each
// tier's defining features inline — choosing between definitions, not labels.
// `Coding.display` must match the CodeSystem, hence these designations.
* #low ^designation[+].language = #en
* #low ^designation[=].value = "Low: thoughts of death; no plan, intent, or behavior; manageable risk factors, strong protective factors"
* #moderate ^designation[+].language = #en
* #moderate ^designation[=].value = "Moderate: suicidal ideation with plan, but no intent or behavior; multiple risk factors, few protective factors"
* #high ^designation[+].language = #en
* #high ^designation[=].value = "High: suicidal ideation with plan, method, and intent to carry out; severe symptoms or acute precipitating event"


ValueSet: SPiERSuicideRiskTierVS
Id: spier-suicide-risk-tier-vs
Title: "SPiER Suicide Risk Tier Value Set"
Description: "The bindable set of instrument-agnostic suicide-risk tiers. Bound (required) to the value of the SPiER Suicide Risk Concept Observation."
* ^status = #draft
* ^experimental = true
* include codes from system SPiERSuicideRiskTier


// --- Concept domain (category) -------------------------------------
// The Gravity domain tag, so a consumer can filter across instruments.

CodeSystem: SPiERConceptDomain
Id: spier-concept-domain
Title: "SPiER Concept Domain"
Description: "Domain categories for SPiER harmonized concept Observations, used as Observation.category so consumers can query the concept layer by domain independent of the originating instrument."
* ^status = #draft
* ^experimental = true
* ^caseSensitive = true
* ^content = #complete

* #suicide-risk "Suicide risk" "The Observation expresses an instrument-agnostic suicide-risk concept. It indicates the domain addressed; it does not by itself confirm a clinical finding."


ValueSet: SPiERConceptDomainVS
Id: spier-concept-domain-vs
Title: "SPiER Concept Domain Value Set"
Description: "Bindable set of SPiER concept-domain categories."
* ^status = #draft
* ^experimental = true
* include codes from system SPiERConceptDomain


// --- How a tier is arrived at -------------------------------------
//
// Every instrument yields the same tier on 93374-7, but not the same way, and
// the difference decides whether a filler must collect an answer. See
// how-to-read.md, "Where the tier comes from", for the per-instrument table.
//
// ⚠️ Marking a `computed` item `required` is a DEFECT, not strictness: it asks
// a clinician for a value nothing produces and nothing consumes. Three C-SSRS
// Questionnaires did, leaving two SPiER-authored QuestionnaireResponses
// non-conformant for months with every gate green. This CodeSystem makes the
// intent machine-readable rather than a matter of knowing the instrument.

CodeSystem: SPiERTierDerivation
Id: spier-tier-derivation
Title: "SPiER Tier Derivation"
Description: "How a suicide-risk tier is arrived at for a given instrument item: computed from other responses, or assigned by the clinician. Determines whether a filler is expected to collect an answer."
* ^status = #draft
* ^experimental = true
* ^caseSensitive = true
* ^content = #complete

* #computed "Computed from responses" "The tier is derived from other items in the same instrument. A filler MUST NOT be required to supply it, and an absent answer is expected rather than missing data. C-SSRS works this way."
* #clinician-assigned "Assigned by the clinician" "The tier is a clinical judgment the instrument asks for directly, and a consumer reads it from the response. An absent answer IS missing data. SAFE-T and PSS-Full work this way."


ValueSet: SPiERTierDerivationVS
Id: spier-tier-derivation-vs
Title: "SPiER Tier Derivation Value Set"
Description: "Bindable set of tier-derivation modes."
* ^status = #draft
* ^experimental = true
* include codes from system SPiERTierDerivation


Extension: TierDerivation
Id: tier-derivation
Title: "Tier Derivation"
Description: "On a Questionnaire item that carries a suicide-risk tier (LOINC 93374-7): whether the tier is computed from other responses or assigned by the clinician. A `computed` item must not be marked `required`, because no filler produces it."
* ^status = #draft
* ^experimental = true
* ^context[+].type = #element
* ^context[=].expression = "Questionnaire.item"
* value[x] only code
* valueCode from SPiERTierDerivationVS (required)


// --- The domain category, as a reusable rule -----------------------
//
// Gravity's leverage is not the domain list; it is the SAME code riding on
// `.category` of every resource in the chain, so one query assembles the whole
// record. See quick-starts.md for the searches and docs/decisions/domain-category-required.md for why
// the slice is 1..1 and why domain and pathway-stage are orthogonal axes.
//
// ⚠️ Written ONCE and inserted, never copied — ~28 profiles' worth of a
// discriminator that must stay byte-identical, since a domain query works only
// while every one of them agrees. Three properties are load-bearing:
//
//  * `#pattern` on `$this`, slicing `#open` — the US Core vitals idiom. Open
//    slicing is what lets standard categories sit ALONGSIDE the domain code
//    rather than compete with it; a blanket extensible binding on the whole
//    array would warn on exactly those legitimate neighbours.
//  * SPLIT IN TWO, so a profile that ALREADY slices `category` can take the
//    slice without re-declaring the slicing and either duplicating the
//    discriminator or fighting the existing one. SPiERInformationSharingConsent
//    is that case and inserts only the second half.
//  * PARAMETERIZED on the element name: not every resource type spells the slot
//    `category` — R4 `Appointment` has none, and carries `serviceCategory`.

RuleSet: SuicideRiskDomainSlicingOn(element)
* {element} 1..*
* {element} ^slicing.discriminator.type = #pattern
* {element} ^slicing.discriminator.path = "$this"
* {element} ^slicing.rules = #open
* {element} ^slicing.description = "Open slicing so resource-specific categories coexist with the SPiER concept-domain tag."

RuleSet: SuicideRiskDomainSliceOn(element)
* {element} contains suicideRisk 1..1
* {element}[suicideRisk] = SPiERConceptDomain#suicide-risk
* {element}[suicideRisk] MS
* {element}[suicideRisk] ^short = "SPiER concept domain: suicide risk"
* {element}[suicideRisk] ^definition = "Marks this resource as part of the suicide-safer care record, so a consumer can retrieve the whole chain by domain without knowing which instrument or workflow step produced it. Screening-level: it indicates the domain addressed, not a confirmed clinical finding."

RuleSet: SuicideRiskDomainSlicing
* insert SuicideRiskDomainSlicingOn(category)

RuleSet: SuicideRiskDomainSlice
* insert SuicideRiskDomainSliceOn(category)

// The common case — a profile whose `category` is not yet sliced.
RuleSet: SuicideRiskDomainCategory
* insert SuicideRiskDomainSlicing
* insert SuicideRiskDomainSlice

// --- Standard categories, as NAMED slices ---------------------------
//
// ⚠️ A standard category MUST be a named slice, never `category[+]`. The domain
// slice is `1..1` on a `#pattern`-discriminated `$this`, so SUSHI resolves it
// onto index 0 and OVERWRITES whatever a whole-value `category[+] = <coding>`
// wrote there. 23 of 25 example Instances were losing their `survey` /
// `procedure` / `problem-list-item` / SNOMED category exactly that way, and
// nothing caught it — a missing optional category is not a validation error, so
// a clean validator run was never evidence the category survived.
//
// A SUB-element write (`category[+].text`) is the one safe form: the coding
// merges into that same CodeableConcept and both survive. SUSHI prints the
// IDENTICAL advisory for both shapes, which is why check-sushi-output.mjs
// allows it for `Communication` only — if another resource type emits it, read
// the generated JSON before touching that allowlist.
//
// Each slice assigns its value at `1..1`, so SUSHI populates it into every
// instance and instances do NOT restate it. Slicing stays `#open`, so naming
// one standard category still permits any number of unsliced others.

// A survey-derived instrument Observation: `survey` + the domain tag.
//
// The profiles that insert this have US Core Observation Screening Assessment as
// their Parent, which already slices `category` (discriminator `value` on
// `$this`) and already declares a `survey` slice at `1..1`. So this adds the
// domain slice to US Core's slicing and nothing else: re-declaring the slicing
// or a second `survey` slice in a child profile would contradict the parent.
// Instances keep writing `category[survey]` — it is US Core's slice name.
RuleSet: SurveyAndSuicideRiskCategory
* insert SuicideRiskDomainSlice

// The other standard categories. Each keeps the display
// its instances already used, so naming the slice preserves the coding exactly
// rather than reducing it to a bare code.

// For an Observation whose Parent is US Core Simple Observation. US Core has
// already sliced `category` and offers `us-core` (required binding over the
// observation-category codes) as the slot for a standard category, so
// `procedure` goes there rather than into a slice of SPiER's own, which the same
// coding would also match.
RuleSet: ProcedureAndSuicideRiskCategory
* category[us-core] 1..1
* category[us-core] = http://terminology.hl7.org/CodeSystem/observation-category#procedure
* category[us-core] MS
* category[us-core] ^short = "Standard HL7 observation category: procedure"
* insert SuicideRiskDomainSlice

// For a Condition whose Parent is US Core Condition Problems and Health
// Concerns. US Core has already sliced `category` and requires its `us-core`
// slice (problem-list-item | health-concern), so `problem-list-item` is fixed
// there rather than in a slice of SPiER's own that the same coding would match.
RuleSet: ProblemListAndSuicideRiskCategory
* category[us-core] = http://terminology.hl7.org/CodeSystem/condition-category#problem-list-item "Problem List Item"
* category[us-core] ^short = "Problem list item: the US Core problem/health-concern category"
* insert SuicideRiskDomainSlice

// The safety-plan CarePlans. The two NARRATIVE plans additionally carry the
// LOINC document type; the CAMS plans carry only the SNOMED artifact code.
RuleSet: TreatmentEscalationPlanSlice
* category contains treatmentEscalationPlan 1..1
* category[treatmentEscalationPlan] = http://snomed.info/sct#735324008 "Treatment escalation plan (record artifact)"
* category[treatmentEscalationPlan] ^short = "SNOMED CT record-artifact type: treatment escalation plan"

RuleSet: SafetyPlanAndSuicideRiskCategory
* insert SuicideRiskDomainSlicing
* insert TreatmentEscalationPlanSlice
* insert SuicideRiskDomainSlice

// `suicidePreventionNote` is 1..1 — required on the two NARRATIVE safety plans
// (Stanley-Brown, CRP) and nothing else. The CAMS plans share the runtime
// factory but not the code, and use the plain rule set above.
// docs/decisions/safety-plan-section-codes.md carries the caveat that makes it defensible: `87626-8` is
// a document-type concept carried for discoverability, NOT a claim that the
// plan is a document.
//
// ⚠️ What 1..1 buys is NOT "the build catches this everywhere". min=1 with a
// fixed value means SUSHI AUTO-POPULATES the slice, so no FSH-authored Instance
// can violate it. It bites only on HAND-AUTHORED FHIR, which never passes
// through SUSHI — the population scenarios and ig/input/resources/questionnaires/, where one
// safety plan had omitted the code invisibly to every offline gate.
//
// The explicit `category[suicidePreventionNote] = …` lines in stanley-brown.fsh
// and crp.fsh are redundant but kept: assigned BY SLICE NAME they resolve onto
// this slice rather than appending a duplicate, and keep the example readable
// instead of relying on an invisible auto-fill.

RuleSet: SafetyPlanNoteAndSuicideRiskCategory
* insert SuicideRiskDomainSlicing
* insert TreatmentEscalationPlanSlice
* category contains suicidePreventionNote 1..1
* category[suicidePreventionNote] = http://loinc.org#87626-8 "Suicide prevention note"
* category[suicidePreventionNote] ^short = "LOINC document type: suicide prevention note"
* insert SuicideRiskDomainSlice

// `Appointment` only. `serviceCategory` is 0..* with an `example` binding, so a
// SPiER code is conformant. The searched VALUE is unchanged; the parameter NAME
// differs, which is why quick-starts.md lists Appointment separately.
RuleSet: SuicideRiskDomainServiceCategory
* insert SuicideRiskDomainSlicingOn(serviceCategory)
* insert SuicideRiskDomainSliceOn(serviceCategory)


// ─── The status a record may carry ───
// These profiles once fixed `status` to the code a record is first written with,
// so correcting, completing or retracting one made it stop conforming. Each set
// is that first code plus the ones that say what happened to the record since.
// `preliminary` and `draft` stay out: a result is derived from a completed form,
// and a plan from a finished one. SPiERMeansSafetyAction has its own rule.

ValueSet: SPiERResultStatus
Id: spier-result-status
Title: "SPiER Result Status"
Description: "Statuses of a result derived from a completed form: final when first written, amended or corrected if it later changes, entered-in-error if it is retracted."
* ^status = #draft
* ^experimental = true
* http://hl7.org/fhir/observation-status#final "Final"
* http://hl7.org/fhir/observation-status#amended "Amended"
* http://hl7.org/fhir/observation-status#corrected "Corrected"
* http://hl7.org/fhir/observation-status#entered-in-error "Entered in Error"


ValueSet: SPiERPlanStatus
Id: spier-plan-status
Title: "SPiER Safety Plan Status"
Description: "Statuses of a safety or treatment plan: active when in force, completed when a newer plan replaces it or the work ends, revoked if it is withdrawn, entered-in-error if it is retracted."
* ^status = #draft
* ^experimental = true
* http://hl7.org/fhir/request-status#active "Active"
* http://hl7.org/fhir/request-status#completed "Completed"
* http://hl7.org/fhir/request-status#revoked "Revoked"
* http://hl7.org/fhir/request-status#entered-in-error "Entered in Error"


ValueSet: SPiERCompletedActStatus
Id: spier-completed-act-status
Title: "SPiER Completed Act Status"
Description: "Statuses of a record that something was done: completed, or entered-in-error if the record is retracted."
* ^status = #draft
* ^experimental = true
* http://hl7.org/fhir/event-status#completed "Completed"
* http://hl7.org/fhir/event-status#entered-in-error "Entered in Error"


Profile: SPiERSuicideRiskConcept
Parent: USCoreObservationScreeningAssessmentProfile
Id: spier-suicide-risk-concept
Title: "SPiER Suicide Risk Concept Observation"
Description: "The instrument-agnostic suicide-risk concept derived from a completed screening or assessment: LOINC 93374-7, a common risk-tier value, an interpretation flag, the domain category, and a derivedFrom link to the source QuestionnaireResponse or instrument Observations. A screening-level, unconfirmed signal that flags a need for follow-up. It is not a diagnosis, and is to be verified by a care team member."
* ^status = #draft
* ^experimental = true
* status from SPiERResultStatus (required)
* code = http://loinc.org#93374-7
// Standard `survey` category + the domain tag: retrievable with the rest of the
// record by category alone, and conformant to
// us-core-observation-screening-assessment.
* insert SurveyAndSuicideRiskCategory
* value[x] 1..1
* value[x] only CodeableConcept
* value[x] from SPiERSuicideRiskTierVS (required)
// Must-Support — producer SHALL populate, consumer SHALL process.
* status MS
* code MS
* subject MS
* effective[x] MS
* value[x] MS
* interpretation MS
* category[suicideRisk] MS
* derivedFrom MS
// Universal actionable flag. SPiER's examples use POS/NEG; the instrument layer
// uses A/H/L, and nothing enforces either — docs/decisions/interpretation-vocabularies.md records that
// split, which is unresolved rather than settled.
* interpretation 1..1
* interpretation from http://hl7.org/fhir/ValueSet/observation-interpretation (extensible)
// Provenance is mandatory: the concept is derived, never freestanding.
* derivedFrom 1..*
* subject 1..1
* subject only Reference(USCorePatientProfile)
* effective[x] 1..1
* effective[x] only dateTime or Period


// --- Illustrative examples (PENDING CLINICAL SIGN-OFF) -------------
// ASQ publishes only 3 dispositions, so this is a `wider` (lossy) mapping — it
// cannot resolve low vs moderate vs high. Illustrative, not ratified.

Instance: ExampleSuicideRiskConceptFromASQ
InstanceOf: SPiERSuicideRiskConcept
Title: "Example: Suicide Risk Concept derived from a non-acute positive ASQ"
Description: "Illustrative harmonized concept Observation: a non-acute positive ASQ screen mapped to the moderate tier, derived from the ASQ result Observation. Crosswalk pending clinical sign-off."
Usage: #example
* status = #final
* category[suicideRisk] = SPiERConceptDomain#suicide-risk
* code = http://loinc.org#93374-7 "Suicide risk level"
* subject = Reference(Patient/example)
* performer = Reference(Practitioner/practitioner-1)
* effectiveDateTime = "2026-06-05T14:20:00Z"
* derivedFrom[+] = Reference(ExampleASQResultNonAcutePositive)
* valueCodeableConcept = SPiERSuicideRiskTier#moderate "Moderate risk"
* interpretation[+] = http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation#POS "Positive"
* interpretation[=].text = "Non-acute positive ASQ screen mapped to the moderate tier (wider: ASQ cannot resolve finer severity). Illustrative; pending clinical sign-off."


Instance: ExampleSuicideRiskConceptFromCSSRS
InstanceOf: SPiERSuicideRiskConcept
Title: "Example: Suicide Risk Concept derived from a high-risk C-SSRS"
Description: "Harmonized concept Observation: a high-risk C-SSRS screener mapped to the high tier, derived from the C-SSRS risk-level Observation. Illustrative; pending clinical sign-off."
Usage: #example
* status = #final
* category[suicideRisk] = SPiERConceptDomain#suicide-risk
* code = http://loinc.org#93374-7 "Suicide risk level"
* subject = Reference(Patient/example)
* performer = Reference(Practitioner/practitioner-1)
* effectiveDateTime = "2026-03-19T11:00:00Z"
* derivedFrom[+] = Reference(ExampleCSSRSScreenerHighRisk)
* valueCodeableConcept = SPiERSuicideRiskTier#high "High risk"
* interpretation[+] = http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation#POS "Positive"


Instance: ExampleSuicideRiskConceptFromPHQ9
InstanceOf: SPiERSuicideRiskConcept
Title: "Example: Suicide Risk Concept derived from PHQ-9 Item 9"
Description: "Harmonized concept Observation: a PHQ-9 Item 9 score of 2 mapped to the moderate tier, derived from the PHQ-9 Item 9 Observation. Illustrative; pending clinical sign-off."
Usage: #example
* status = #final
* category[suicideRisk] = SPiERConceptDomain#suicide-risk
* code = http://loinc.org#93374-7 "Suicide risk level"
* subject = Reference(Patient/example)
* performer = Reference(Patient/example)
* effectiveDateTime = "2026-03-19T10:30:00Z"
* derivedFrom[+] = Reference(ExamplePHQ9Item9Positive)
* valueCodeableConcept = SPiERSuicideRiskTier#moderate "Moderate risk"
* interpretation[+] = http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation#POS "Positive"


Instance: ExampleSuicideRiskConceptFromSBQR
InstanceOf: SPiERSuicideRiskConcept
Title: "Example: Suicide Risk Concept derived from SBQ-R"
Description: "Harmonized concept Observation: an SBQ-R total of 9 (above the inpatient cutoff) mapped to the high tier, derived from the SBQ-R total-score Observation. Illustrative; pending clinical sign-off."
Usage: #example
* status = #final
* category[suicideRisk] = SPiERConceptDomain#suicide-risk
* code = http://loinc.org#93374-7 "Suicide risk level"
* subject = Reference(Patient/example)
* performer = Reference(Patient/example)
* effectiveDateTime = "2026-03-19T10:45:00Z"
* derivedFrom[+] = Reference(ExampleSBQRTotalScore9)
* valueCodeableConcept = SPiERSuicideRiskTier#high "High risk"
* interpretation[+] = http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation#POS "Positive"

// ─── A tier branch: its code and its condition from ONE parameter ───
// A pathway action that applies to one suicide-risk tier names that tier
// twice: as `action.code`, which SPiER's runtime and any consumer reading the
// schedule as data select on, and as the `condition[applicability]` FHIRPath a
// CPG engine EXECUTES. Typed by hand, the two could disagree with every test
// green (proved 2026-10-06: tier-low's condition rewritten to `= 'moderate'`
// passed check:pathway and the whole suite). Both are now written from `tier`,
// so they cannot. check:pathway rule (f) still reads the compiled JSON, so a
// branch written WITHOUT this RuleSet is still caught. Used by the pathway's
// tier groups and the reassessment schedule's per-tier actions.
//
// `display` is the CodeSystem display, quoted: TierBranch(low, "Low risk").
// `%episode` is declared by OpenEpisodeVariable, so a plan that inserts this
// inserts that at its root too.
RuleSet: TierBranch(tier, display)
* code[+] = SPiERSuicideRiskTier#{tier} {display}
* condition[+]
  * kind = #applicability
  * expression.language = #text/fhirpath
  * expression.expression = "%episode.entry.resource.extension('http://thespierproject.org/fhir/StructureDefinition/episode-current-risk-tier').value.coding.where(system = 'http://thespierproject.org/fhir/CodeSystem/spier-suicide-risk-tier').code = '{tier}'"

// ─── The variables the conditions read ───
// R4 gives a condition no patient data by name: not from a trigger's `name`, and
// not from the episode in play. The standard `variable` extension declares one. Its
// value is the searchset Bundle, hence `.entry.resource` in the conditions.
// `%subject` is the one name an engine supplies: the $apply parameter, a
// reference such as `Patient/123`.
RuleSet: OpenEpisodeVariable
* extension[+].url = "http://hl7.org/fhir/StructureDefinition/variable"
* extension[=].valueExpression.name = "episode"
* extension[=].valueExpression.description = "The patient's open suicide-safer care episode, which carries the current risk tier. %subject is the subject the plan is applied to."
* extension[=].valueExpression.language = #application/x-fhir-query
* extension[=].valueExpression.expression = "EpisodeOfCare?patient={{%subject}}&type=http://thespierproject.org/fhir/CodeSystem/spier-episode-type|suicide-safer-care&status=planned,waitlist,active,onhold"

RuleSet: LatestItem9Variable
* extension[+].url = "http://hl7.org/fhir/StructureDefinition/variable"
* extension[=].valueExpression.name = "latestItem9"
* extension[=].valueExpression.description = "The patient's most recent PHQ-9 item 9 result that has not been retracted. %subject is the subject the plan is applied to."
* extension[=].valueExpression.language = #application/x-fhir-query
* extension[=].valueExpression.expression = "Observation?patient={{%subject}}&code=http://loinc.org|44260-8&status=final,amended,corrected&_sort=-date&_count=1"

// Newest first and unlimited: the conditions need the latest SCREEN, and an
// assessment writes the same concept under the Clarify Risk stage tag. The tag is
// tested in the condition because `_tag` is not a search the roles must support.
RuleSet: RiskConceptsVariable
* extension[+].url = "http://hl7.org/fhir/StructureDefinition/variable"
* extension[=].valueExpression.name = "riskConcepts"
* extension[=].valueExpression.description = "The patient's harmonized suicide-risk results that have not been retracted, newest first. Each carries the pathway stage of the screen or assessment it came from. %subject is the subject the plan is applied to."
* extension[=].valueExpression.language = #application/x-fhir-query
* extension[=].valueExpression.expression = "Observation?patient={{%subject}}&code=http://loinc.org|93374-7&_profile=http://thespierproject.org/fhir/StructureDefinition/spier-suicide-risk-concept&status=final,amended,corrected&_sort=-date"

// ─── The positive-screen gate, written once ───
// A step that is owed only after a positive screen inserts this. It reads the two
// variables above, so its plan inserts LatestItem9Variable and RiskConceptsVariable
// at the root. Used by the core pathway's assess-risk step and by both setting
// pathways. Why it is shaped this way is at assess-risk
// (suicide-safer-care-pathway.fsh).
RuleSet: PositiveScreenGate
* condition[+]
  * kind = #applicability
  * expression.language = #text/fhirpath
  * expression.expression = "(%latestItem9.entry.resource.value.exists() and %latestItem9.entry.resource.value >= 1) or %riskConcepts.entry.resource.where(meta.tag.where(system = 'http://thespierproject.org/fhir/CodeSystem/spier-pathway-stage' and code = 'identify-possible-risk').exists()).where(effective = %riskConcepts.entry.resource.where(meta.tag.where(system = 'http://thespierproject.org/fhir/CodeSystem/spier-pathway-stage' and code = 'identify-possible-risk').exists()).first().effective).interpretation.coding.where(system = 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation' and code = 'POS').exists()"
