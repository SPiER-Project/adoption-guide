# The harmonized risk tier is an Observation, not a RiskAssessment

**Decided:** recorded 2026-12-22, after comparing the profile with
[R4 RiskAssessment](https://hl7.org/fhir/R4/riskassessment.html). The tier has
been an Observation since the concept layer was written; nothing had said why.
**Rule, as published:** Harmonization and Limitations § *Why the tier is an
Observation*. **Artifact:** `StructureDefinition/spier-suicide-risk-concept` in
[`concept-layer.fsh`](../../ig/input/fsh/concept-layer.fsh).

## The case for RiskAssessment, stated fairly

The FHIR specification leans toward it. It allows an Observation for a single
risk, but says risk assessments and prognosis SHOULD be captured using
RiskAssessment, for consistency. SPiER departs from that SHOULD on purpose. A
separate resource type would also keep the tier apart from the instrument
results that share LOINC `93374-7`.

## Why an Observation

- **RiskAssessment records a prediction.** Its core is `prediction`: an outcome,
  its likelihood and a time frame. A tier states current severity and urgency.
  The instruments do not give a probability, and "high" there could be read as
  one. The example value set defines `high` as "more likely to occur than not".
- **It does not harmonize anything.** Each instrument would still need its
  crosswalk into one tier. The work, and the missing clinical sign-off, stay the
  same.
- **US Core profiles the Observation.** The tier conforms to US Core Observation
  Screening Assessment. US Core has no RiskAssessment profile (its artifact list
  was checked on 2026-12-22), and the resource is maturity level 1 in R4.
- **Everything downstream reads an Observation**: the maps, the measures and the
  role CapabilityStatements.

## What was rejected

- **Publishing both for every result.** Two records of one tier can disagree, and
  a consumer would have to know which to trust.

## What would reopen it

- A partner needing a clinician's overall judgment drawn from several sources.
  RiskAssessment fits that: `basis` for the evidence, `performer` for the
  clinician and `prediction.qualitativeRisk` for the tier. It would sit beside
  the Observation, not replace it.
- US Core or the HL7 Behavioral Health work group profiling RiskAssessment for
  suicide risk.
