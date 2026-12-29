// Pathway Tool Placeholders — minimal ActivityDefinitions
//
// Pathway steps catalogued but not yet fully FHIR-modelled: structural
// metadata only, and deliberately NO LOINC/SNOMED code, NO sdc-questionnaire
// binding and NO derived-Observation profile — each needs verified terminology
// and an authored Questionnaire. docs/decisions/placeholder-activitydefinitions.md says what a consumer
// should read into that, and why plausible placeholder values are the thing not
// to do. Once a tool has both, move it to its own <instrument>.fsh and enrich
// it there (the `assessment-to-ig` skill drives that).
//
// Every AD here still owes two things, both machine-checked: a stage, from
// exactly one PlanDefinition action in pathway-stages.fsh, and a tool-id
// identifier (tool-id-identifier.fsh) — without the latter the catalog silently
// does not list it. `kind` is how the catalog derives the tool's type.

// ─── Clarify Risk ────────────────────────────────────────────


Instance: AdministerLocalRiskAssessment
InstanceOf: ActivityDefinition
Title: "Administer Full Suicide-Risk Assessment / Local Assessment Tool"
Description: "Administer a site-defined full suicide-risk assessment for EHRs that do not use one of the named assessment tools."
Usage: #definition
* url = "http://thespierproject.org/fhir/ActivityDefinition/AdministerLocalRiskAssessment"
* identifier[+].system = "http://thespierproject.org/fhir/identifier/tool-id"
* identifier[=].value = "TL-029"
* name = "AdministerLocalRiskAssessment"
* version = "0.1.0"
* title = "Administer Full Suicide-Risk Assessment / Local Assessment Tool"
* status = #draft
* experimental = true
* publisher = "SPiER"
* description = "Administer a site-defined full suicide-risk assessment. Placeholder ActivityDefinition: no Questionnaire binding or derived-Observation profile authored yet."
* purpose = "Capture thoughts, plan, intent, behavior history, access to means, and risk/protective factors where a local assessment form is used instead of a named tool."
* kind = #ServiceRequest
// Licensing — see instrument-licensing.fsh
* extension[+].url = "http://thespierproject.org/fhir/StructureDefinition/instrument-licensing-status"
* extension[=].valueCode = #spier-authored
* copyright = "SPiER-authored placeholder for a site's own locally-defined risk assessment. SPiER supplies only the workflow slot, with no items, no scoring, and no third-party content. It is published with the SPiER Implementation Guide under the guide's own license (CC0-1.0). Whatever instrument a site plugs into this step carries ITS licensing, which the site must establish itself; this ActivityDefinition makes no claim about it."
