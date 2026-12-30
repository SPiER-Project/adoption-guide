SPiER defines a shared risk tier, but not yet how each instrument's result
translates into it. This page says what that leaves to an adopter, and what the
shared result code means for anyone querying SPiER data. The rules a system
conforms to are on [Conformance](conformance.html).

### Harmonization status {#harmonization-status}

**Published:** the [risk tier](CodeSystem-spier-suicide-risk-tier.html) and the
[SPiER Suicide Risk Concept](StructureDefinition-spier-suicide-risk-concept.html)
that carries it. The pathway, the reassessment schedule and the measures read
these.

**Not published:** which tier each result of each instrument means. Those are
clinical decisions, and suicide-prevention subject-matter experts have not
reviewed SPiER's proposals. SPiER is still developing them.

Two instruments need no translation. In
[SAFE-T](StructureDefinition-spier-safet-risk-level.html) and
[PSS-Full](StructureDefinition-spier-pss-full-risk-level.html) the clinician
chooses the tier directly.

For every other instrument, an adopter that writes the risk concept SHALL decide
which tier each result means, under its own clinical review, before using the
tier to drive care decisions. When you do:

- **Cover every result** the instrument can produce, including a negative one.
- **Do not claim more than the instrument says.** A screen that is only positive
  or negative cannot tell moderate risk from high.
- **Keep the source.** Link the concept to the original result with
  `derivedFrom`.

The tiers on this guide's example risk concepts show the shape of the resource.
They are not recommended translations.

**Declared transformation.**
[Stanley-Brown QuestionnaireResponse → CarePlan](StructureMap-StanleyBrownQRToCarePlan.html)
states how a completed safety-plan questionnaire becomes a safety-plan
`CarePlan`; the Document Safety Actions stage names it in
`PlanDefinition.action.transform`.

**Egress: harmonized tier → LOINC.**
[SPiER Risk Tier → LOINC LL465-6](ConceptMap-SPiERRiskTierToLOINC.html) maps
the tier onto the normative LOINC answer list for `93374-7`, so a consumer
expecting the LOINC-coded value can read a SPiER concept without the local
vocabulary. Two steps are lossy: `imminent` collapses onto LOINC `High`, so a
consumer reading only the LOINC value SHOULD read the SPiER tier alongside it
where the distinction matters; and `no-risk` is omitted, having no LOINC
equivalent. This map is a draft awaiting the same clinical review.

### Why the tier is an Observation {#why-observation}

FHIR has a [RiskAssessment](https://hl7.org/fhir/R4/riskassessment.html)
resource and says risk assessments SHOULD use it, while allowing an Observation
for a single risk. SPiER uses an Observation on purpose:

- **A tier is not a prediction.** RiskAssessment records an outcome and how
  likely it is. The tier states how severe and urgent the risk is now, and the
  instruments behind it do not give a probability.
- **US Core profiles the Observation.** The tier conforms to US Core Observation
  Screening Assessment. US Core has no RiskAssessment profile.

RiskAssessment would not remove the need to translate each result. A system
MAY use one for a clinician's overall judgment drawn from several sources, but
SPiER does not profile it, and it does not replace the
[SPiER Suicide Risk Concept](StructureDefinition-spier-suicide-risk-concept.html).

### Known limitations {#known-limitations}

**Instrument results and the harmonized tier share one code.** Seven
instrument result profiles, for ASQ, BSSA, C-SSRS, CAMS Outcome/Disposition,
PSS-3, PSS-Full, and SAFE-T, are coded LOINC `93374-7` "Suicide risk level" and
carry the same `survey` and `suicide-risk` categories as the
[SPiER Suicide Risk Concept](StructureDefinition-spier-suicide-risk-concept.html).
A search on code and category returns all of them together, and nothing in the
resource marks which layer it belongs to except its value's code system and
its `derivedFrom` chain. A consumer SHALL NOT treat an Observation as the
harmonized tier on its code alone; it SHALL check that the value comes from
[SPiERSuicideRiskTier](CodeSystem-spier-suicide-risk-tier.html).
[Quick Starts](quick-starts.html#risk-tier) has the query. A distinguishing
code is planned and not yet published.

**Placing these results on `93374-7` is SPiER's choice, not the instrument
developers'.** LOINC publishes `93374-7` as part of its C-SSRS content. SPiER uses it for the
other instruments' results so that every result can be found and compared in
one place, but the ASQ, BSSA, CAMS, PSS-3, PSS-Full and SAFE-T developers have
not reviewed or agreed to their results being normalized onto it. Until they
have, treat the `93374-7` coding of those results as SPiER's proposal.
