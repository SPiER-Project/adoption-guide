// =============================================================
// Stanley-Brown Safety Plan
// =============================================================
// Evidence-based safety planning intervention. Unlike the screeners,
// Stanley-Brown produces a CarePlan resource (not an Observation),
// with one activity per step of the safety plan template.
//
// SPiER models the six steps of the Stanley-Brown form (dated 05-02-2024), in
// its order and words:
//   1. Warning signs        2. Internal coping       3. Social distractions
//   4. Crisis support       5. Professional support  6. Lethal means safety
//
// There is no seventh step. Until 2026-12-01 SPiER carried a "Step 7: reason
// for living" that appears on no edition of the form; the authors require the
// form unchanged, so it was removed (docs/instruments/Stanley-Brown/README.md).
//
// Each activity is identified by a SPiER-local section code from
// http://thespierproject.org/fhir/CodeSystem/safety-plan-section, with the human label kept in
// detail.code.text. LOINC publishes nothing at this granularity — see
// safety-plan-section.fsh for the exhaustive LOINC 2.82 search behind that
// conclusion and for why the six 766xx-x codes this repo used to assert had to
// be withdrawn (they do not exist; issue #220).
//
// Existing Questionnaire:
//   http://thespierproject.org/fhir/Questionnaire/StanleyBrownSafetyPlan|2.0.0
// =============================================================


// ─── CarePlan profile ────────────────────────────────────────

Profile: SPiERStanleyBrownSafetyPlan
Parent: USCoreCarePlanProfile
Id: spier-stanley-brown-safety-plan
Title: "SPiER Stanley-Brown Safety Plan CarePlan"
Description: "A CarePlan derived from a completed Stanley-Brown Safety Plan QuestionnaireResponse. Carries one CarePlan.activity per step of the form, in the form's order; each activity is identified by a SPiER-local safety-plan section code in detail.code, carries the form's step heading in detail.code.text, and holds the step's entries in detail.description: one per line, numbered and labelled as the form prints them. The authors' attribution travels in CarePlan.description, because the authors require it on every copy of the plan."
* ^status = #draft
* ^experimental = true
* status 1..1
* status = #active (exactly)
* intent 1..1
* intent = #plan (exactly)
* category 1..*
* category.coding 1..*
* subject 1..1
* subject only Reference(USCorePatientProfile)
// When the plan took effect. The safety-plan-before-discharge measure dates a
// plan by period.start and nothing else, so a plan without it can never count.
// `created` is when the record was written — the same instant for a plan
// derived from a completed response, but not the element the measure reads.
* period 1..1
* period.start 1..1
// The plan names itself, and carries the authors' notice word for word. The
// authors require it on every copy of the plan, including one in an EHR, so
// it is fixed here rather than left to a producer.
* title 1..1
* title = "Stanley-Brown Safety Plan" (exactly)
* description 1..1
* description = "The Stanley-Brown Safety Plan is copyrighted by Barbara Stanley, PhD & Gregory K. Brown, PhD (2008, 2021). Individual use of the Stanley-Brown Safety Plan form is permitted. Written permission from the authors is required for any changes to this form or use of this form in the electronic medical record. Additional resources are available from www.suicidesafetyplan.com." (exactly)
// Every activity IS a named step, so the section code is the discriminator.
// Slicing is left open, but with a required binding plus 1..1 on all six
// slices the steps are already exhaustive.
* activity 1..*
* activity ^slicing.discriminator.type = #pattern
* activity ^slicing.discriminator.path = "detail.code"
* activity ^slicing.rules = #open
* activity contains
    warningSigns 1..1 and
    internalCoping 1..1 and
    socialDistraction 1..1 and
    crisisSupport 1..1 and
    professionalSupport 1..1 and
    lethalMeansSafety 1..1
* activity[warningSigns].detail.code = SafetyPlanSectionCodes#warning-signs
* activity[internalCoping].detail.code = SafetyPlanSectionCodes#internal-coping
* activity[socialDistraction].detail.code = SafetyPlanSectionCodes#social-distraction
* activity[crisisSupport].detail.code = SafetyPlanSectionCodes#crisis-support
* activity[professionalSupport].detail.code = SafetyPlanSectionCodes#professional-support
* activity[lethalMeansSafety].detail.code = SafetyPlanSectionCodes#lethal-means-safety
* activity.detail.code 1..1
* activity.detail.code from StanleyBrownSafetyPlanSection (required)
* activity.detail.status 1..1
* activity.detail.description 0..1
// Must-Support — a producer SHALL populate these; a consumer SHALL process them.
* status MS
* subject MS
* period MS
* period.start MS
* created MS
* title MS
* description MS
* category MS
// SNOMED treatment-escalation-plan artifact type, the LOINC suicide-prevention
// note type, and the Gravity-pattern domain tag, so this resource is retrievable
// with the rest of the suicide-safer care record by category alone (#262).
* insert SafetyPlanNoteAndSuicideRiskCategory
* activity MS
* activity.detail.code MS


// ─── ActivityDefinition ──────────────────────────────────────

Instance: AdministerStanleyBrown
InstanceOf: ActivityDefinition
Title: "Author Stanley-Brown Safety Plan"
Description: "Collaboratively complete a Stanley-Brown Safety Plan with the patient and persist the result as a CarePlan with one activity per step."
Usage: #definition
* url = "http://thespierproject.org/fhir/ActivityDefinition/AdministerStanleyBrown"
* identifier[+].system = "http://thespierproject.org/fhir/identifier/tool-id"
* identifier[=].value = "TL-007"
* name = "AdministerStanleyBrown"
* version = "0.1.0"
* title = "Author Stanley-Brown Safety Plan"
* status = #draft
* experimental = true
* publisher = "SPiER"
* description = "Collaboratively complete a Stanley-Brown Safety Plan with the patient and persist the result as a CarePlan profiled by SPiERStanleyBrownSafetyPlan. Each of the form's six steps becomes a CarePlan.activity carrying its SPiER-local safety-plan section code. The plan is the patient's own: nothing in it is pre-filled. Crisis lines and other local resources the clinician wants to discuss are offered in the conversation, and enter the plan only as the patient chooses them."
* purpose = "Establish a written, individualized plan a patient can use to manage suicidal crises. Belongs to the Document Safety Actions stage of the suicide-safer care pathway."
* kind = #ServiceRequest
* topic[+] = http://snomed.info/sct#225337009 "Suicide risk assessment (procedure)"
* code = http://snomed.info/sct#735324008 "Treatment escalation plan (record artifact)"
* relatedArtifact[+].type = #depends-on
* relatedArtifact[=].display = "Stanley-Brown Safety Plan template"
* relatedArtifact[=].resource = "http://thespierproject.org/fhir/Questionnaire/StanleyBrownSafetyPlan|2.0.0"
// Licensing (#127) — see ig/input/fsh/instrument-licensing.fsh
* extension[+].url = "http://thespierproject.org/fhir/StructureDefinition/instrument-licensing-status"
* extension[=].valueCode = #registration
* copyright = "The Stanley-Brown Safety Plan is copyrighted by Barbara Stanley, PhD and Gregory K. Brown, PhD (2008, 2021). Individual use of the form is permitted. **Written permission from the authors is required to change or translate the form, or to reproduce or program it in an electronic medical record or other digital application** — which is exactly what an EHR integration built from this ActivityDefinition would be. For-profit use is by separate discussion with the authors. SPiER has permission to show the form. That permission does NOT cover using it in practice and does NOT transfer to an adopting system, so an adopting system must obtain its own from the authors before using the form with patients. See www.suicidesafetyplan.com. Basis: the notice recorded on the SPiER Stanley-Brown Questionnaire (ig/input/resources/questionnaires/Stanley-Brown/), the authors' published terms as retrieved 2026-11-23, and maintainer confirmation of SPiER's permission on 2026-11-23. No written grant is on file under issue #64."



// ─── Example ─────────────────────────────────────────────────

Instance: ExampleStanleyBrownSafetyPlan
InstanceOf: SPiERStanleyBrownSafetyPlan
Title: "Example — Completed Stanley-Brown Safety Plan"
Description: "Sample CarePlan showing all six Stanley-Brown steps populated for an example patient. Each activity carries its SPiER-local section code and the form's step heading, and lists the step's entries one per line, numbered and labelled as the form prints them. The authors' attribution is the plan's description."
Usage: #example
* status = #active
* category[suicidePreventionNote] = http://loinc.org#87626-8 "Suicide prevention note"
* intent = #plan
* category[suicideRisk] = SPiERConceptDomain#suicide-risk
* subject = Reference(Patient/example)
* created = "2026-08-08T14:30:00Z"
* period.start = "2026-08-08T14:30:00Z"
* addresses[+].display = "Risk for suicide"
* activity[+].detail
  * code = SafetyPlanSectionCodes#warning-signs
  * code.text = "STEP 1: WARNING SIGNS"
  * status = #in-progress
  * description = "1. Sleep disruption\n2. Isolation from friends\n3. Thoughts of being a burden"
* activity[+].detail
  * code = SafetyPlanSectionCodes#internal-coping
  * code.text = "STEP 2: INTERNAL COPING STRATEGIES – THINGS I CAN DO TO TAKE MY MIND OFF MY PROBLEMS WITHOUT CONTACTING ANOTHER PERSON"
  * status = #in-progress
  * description = "1. Long walk\n2. Cold shower\n3. Breathing exercise from app"
* activity[+].detail
  * code = SafetyPlanSectionCodes#social-distraction
  * code.text = "STEP 3: PEOPLE AND SOCIAL SETTINGS THAT PROVIDE DISTRACTION"
  * status = #in-progress
  * description = "1. Name: Brother; Contact: 555-0102\n2. Name: Neighbour Sam\n3. Place: Coffee shop on 2nd Ave; Address: 2nd Ave and Main St\n4. Place: Public library"
* activity[+].detail
  * code = SafetyPlanSectionCodes#crisis-support
  * code.text = "STEP 4: PEOPLE WHOM I CAN ASK FOR HELP DURING A CRISIS"
  * status = #in-progress
  * description = "1. Name: Best friend Maria; Contact: 555-0143\n2. Name: Aunt Carol; Contact: 555-0188"
* activity[+].detail
  * code = SafetyPlanSectionCodes#professional-support
  * code.text = "STEP 5: PROFESSIONALS OR PROFESSIONAL SERVICES I CAN CONTACT DURING A CRISIS"
  * status = #in-progress
  * description = "1. Professional/Services Name: Dr. Chen; Phone: 555-0200; Emergency Contact: Clinic after-hours line 555-0201\n2. Emergency Department: Memorial ED; Emergency Department Address: 100 Hospital Dr; Emergency Department Phone: 555-0911\n3. Crisis Line Phone (e.g. 988): 988"
* activity[+].detail
  * code = SafetyPlanSectionCodes#lethal-means-safety
  * code.text = "STEP 6: MAKING THE ENVIRONMENT SAFER (PLAN FOR LETHAL MEANS SAFETY)"
  * status = #in-progress
  * description = "1. Roommate to hold medications until follow-up\n2. Gun-lock voucher accepted from clinic"


Instance: ExampleStanleyBrownSafetyPlanResponse
InstanceOf: QuestionnaireResponse
Title: "Example — Stanley-Brown Safety Plan QuestionnaireResponse"
Description: "Source Stanley-Brown Safety Plan QuestionnaireResponse carrying the same content as the ExampleStanleyBrownSafetyPlan CarePlan. Each numbered line of the form is one occurrence of a repeating group nested in its step. It is the input the StanleyBrownQRToCarePlan StructureMap transforms into a safety-plan CarePlan."
Usage: #example
* status = #completed
* questionnaire = "http://thespierproject.org/fhir/Questionnaire/StanleyBrownSafetyPlan|2.0.0"
* subject = Reference(Patient/example)
* authored = "2026-08-08T14:00:00Z"
* item[+].linkId = "step-1-warning-signs"
* item[=].item[+].linkId = "1-warning-sign"
* item[=].item[=].item[+].linkId = "1-warning-sign-text"
* item[=].item[=].item[=].answer.valueString = "Sleep disruption"
* item[=].item[+].linkId = "1-warning-sign"
* item[=].item[=].item[+].linkId = "1-warning-sign-text"
* item[=].item[=].item[=].answer.valueString = "Isolation from friends"
* item[=].item[+].linkId = "1-warning-sign"
* item[=].item[=].item[+].linkId = "1-warning-sign-text"
* item[=].item[=].item[=].answer.valueString = "Thoughts of being a burden"
* item[+].linkId = "step-2-internal-coping"
* item[=].item[+].linkId = "2-coping-strategy"
* item[=].item[=].item[+].linkId = "2-coping-strategy-text"
* item[=].item[=].item[=].answer.valueString = "Long walk"
* item[=].item[+].linkId = "2-coping-strategy"
* item[=].item[=].item[+].linkId = "2-coping-strategy-text"
* item[=].item[=].item[=].answer.valueString = "Cold shower"
* item[=].item[+].linkId = "2-coping-strategy"
* item[=].item[=].item[+].linkId = "2-coping-strategy-text"
* item[=].item[=].item[=].answer.valueString = "Breathing exercise from app"
* item[+].linkId = "step-3-social-distraction"
* item[=].item[+].linkId = "3-person"
* item[=].item[=].item[+].linkId = "3-person-name"
* item[=].item[=].item[=].answer.valueString = "Brother"
* item[=].item[=].item[+].linkId = "3-person-contact"
* item[=].item[=].item[=].answer.valueString = "555-0102"
* item[=].item[+].linkId = "3-person"
* item[=].item[=].item[+].linkId = "3-person-name"
* item[=].item[=].item[=].answer.valueString = "Neighbour Sam"
* item[=].item[+].linkId = "3-place"
* item[=].item[=].item[+].linkId = "3-place-name"
* item[=].item[=].item[=].answer.valueString = "Coffee shop on 2nd Ave"
* item[=].item[=].item[+].linkId = "3-place-address"
* item[=].item[=].item[=].answer.valueString = "2nd Ave and Main St"
* item[=].item[+].linkId = "3-place"
* item[=].item[=].item[+].linkId = "3-place-name"
* item[=].item[=].item[=].answer.valueString = "Public library"
* item[+].linkId = "step-4-crisis-support"
* item[=].item[+].linkId = "4-person"
* item[=].item[=].item[+].linkId = "4-person-name"
* item[=].item[=].item[=].answer.valueString = "Best friend Maria"
* item[=].item[=].item[+].linkId = "4-person-contact"
* item[=].item[=].item[=].answer.valueString = "555-0143"
* item[=].item[+].linkId = "4-person"
* item[=].item[=].item[+].linkId = "4-person-name"
* item[=].item[=].item[=].answer.valueString = "Aunt Carol"
* item[=].item[=].item[+].linkId = "4-person-contact"
* item[=].item[=].item[=].answer.valueString = "555-0188"
* item[+].linkId = "step-5-professionals"
* item[=].item[+].linkId = "5-professional"
* item[=].item[=].item[+].linkId = "5-professional-name"
* item[=].item[=].item[=].answer.valueString = "Dr. Chen"
* item[=].item[=].item[+].linkId = "5-professional-phone"
* item[=].item[=].item[=].answer.valueString = "555-0200"
* item[=].item[=].item[+].linkId = "5-professional-emergency-contact"
* item[=].item[=].item[=].answer.valueString = "Clinic after-hours line 555-0201"
* item[=].item[+].linkId = "5-emergency-department"
* item[=].item[=].item[+].linkId = "5-emergency-department-name"
* item[=].item[=].item[=].answer.valueString = "Memorial ED"
* item[=].item[=].item[+].linkId = "5-emergency-department-address"
* item[=].item[=].item[=].answer.valueString = "100 Hospital Dr"
* item[=].item[=].item[+].linkId = "5-emergency-department-phone"
* item[=].item[=].item[=].answer.valueString = "555-0911"
* item[=].item[+].linkId = "5-crisis-line"
* item[=].item[=].item[+].linkId = "5-crisis-line-phone"
* item[=].item[=].item[=].answer.valueString = "988"
* item[+].linkId = "step-6-lethal-means"
* item[=].item[+].linkId = "6-safety-step"
* item[=].item[=].item[+].linkId = "6-safety-step-text"
* item[=].item[=].item[=].answer.valueString = "Roommate to hold medications until follow-up"
* item[=].item[+].linkId = "6-safety-step"
* item[=].item[=].item[+].linkId = "6-safety-step-text"
* item[=].item[=].item[=].answer.valueString = "Gun-lock voucher accepted from clinic"
