/*
 * SPiER Suicide-Safer Care measure logic
 * =============================================================
 * Every population criterion referenced by the Measures in
 * ig/input/fsh/measure-and-share.fsh. One named define per criterion; the
 * Measure references it by name via `criteria.language = text/cql-identifier`.
 *
 * Two things to know before reading:
 *
 *  1. RETRIEVES FILTER ON SPiER PROFILES, not on codes. SPiER's stage-5/6/7
 *     artifacts are distinguished by profile and by extension values rather
 *     than by a code in a value set — a follow-up Appointment and a routine
 *     Appointment differ by conformance claim, not by a SNOMED code. So the
 *     library retrieves the base resource type and filters with the
 *     `ConformsTo` helper below. That also keeps the library computable
 *     against a plain FHIR server with no SPiER-specific search parameters.
 *
 *  2. EVERY DEFINE IS BOOLEAN. These are patient-based measures (see the
 *     population-basis note in measure-and-share.fsh), so each criterion
 *     answers "is this patient in this population", not "which resources
 *     qualify". Where a patient could have several qualifying index events in
 *     one period, the define picks the most recent — stated in the Measure's
 *     population description too, so the rule is visible without reading CQL.
 *
 * ─── THIS FILE IS COMPILED. Do not treat it as prose. ───────
 *
 * The IG Publisher translates it to ELM on every run and attaches the result to
 * Library/SPiERSuicideSaferCareMeasures, which all eight Measures reference via
 * `Measure.library`. A translation error is a publisher error, and
 * `ig-publish.yml` fails the build on it.
 *
 * What makes that happen is ONE line in sushi-config.yaml:
 *
 *     parameters:
 *       path-binary:
 *         - input/cql
 *
 * `path-binary` is the CQL loader's activation switch — the IG-parameters
 * CodeSystem defines it as "files ... only used in the context of the CQL
 * loader". Without it the publisher walks straight past input/cql and says
 * nothing at all, which is exactly what happened in #201: that revision
 * published a Library with no `path-binary`, concluded from the silent log that
 * the publisher cannot translate CQL, and moved this file to ig/drafts/. The
 * conclusion was wrong — the capability was there, the switch was not. Issue
 * #212 re-tested it and captured the log lines that prove it:
 *
 *     Translating CQL source in folder .../ig/input/cql
 *     Translating CQL source in file .../SPiERSuicideSaferCareMeasures.cql
 *     Translation failed with (5) errors; see the error log for more information.
 *
 * Those five errors were real defects in this file, invisible for as long as
 * nothing compiled it. See the `Interval` helpers below.
 *
 * The TypeScript engine in packages/core/src/lib/measures.ts remains the *executable
 * reference implementation* — it is what the app runs and what `npm test`
 * covers. This library is the portable, normative statement of the same
 * criteria, so a consumer can evaluate the measures without reimplementing
 * them. tests/measures.test.ts ties the Measure criterion names to the TS
 * implementations; the publisher ties them to this file; and
 * tests/measuresCqlParity.test.ts EXECUTES this file against the TypeScript,
 * patient by patient, and fails where the two answers differ. Change a window
 * here and that test should go red until measures.ts agrees.
 */

library SPiERSuicideSaferCareMeasures version '1.0.0'

using FHIR version '4.0.1'

include FHIRHelpers version '4.0.1' called FHIRHelpers

// ─── Terminology ─────────────────────────────────────────────

codesystem "LOINC": 'http://loinc.org'
codesystem "ObservationInterpretation": 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation'
codesystem "SPiER Pathway Stage": 'http://thespierproject.org/fhir/CodeSystem/spier-pathway-stage'
codesystem "SPiER Handoff Content": 'http://thespierproject.org/fhir/CodeSystem/spier-handoff-content'
codesystem "SPiER Episode Closure Reason": 'http://thespierproject.org/fhir/CodeSystem/spier-episode-closure-reason'

code "Suicide risk level": '93374-7' from "LOINC" display 'Suicide risk level'
code "Positive": 'POS' from "ObservationInterpretation" display 'Positive'
code "Identify possible risk": 'identify-possible-risk' from "SPiER Pathway Stage"
code "Clarify risk": 'clarify-risk' from "SPiER Pathway Stage"
code "Safety plan copy": 'safety-plan-copy' from "SPiER Handoff Content"
code "Deceased": 'deceased' from "SPiER Episode Closure Reason"
code "Administrative closure": 'administrative' from "SPiER Episode Closure Reason"

parameter "Measurement Period" Interval<DateTime>

context Patient

// ─── Profile canonicals ──────────────────────────────────────
// Named rather than inlined so a reader can see at a glance exactly which
// stage-1..7 artifacts this stage measures over — and so a typo is a
// one-place fix.

define "Risk Concept Profile": 'http://thespierproject.org/fhir/StructureDefinition/spier-suicide-risk-concept'
define "Stanley Brown Profile": 'http://thespierproject.org/fhir/StructureDefinition/spier-stanley-brown-safety-plan'
define "Crisis Response Plan Profile": 'http://thespierproject.org/fhir/StructureDefinition/spier-crisis-response-plan'
define "Lethal Means Counseling Profile": 'http://thespierproject.org/fhir/StructureDefinition/spier-lethal-means-counseling'
define "Safety Handoff Profile": 'http://thespierproject.org/fhir/StructureDefinition/spier-safety-handoff'
define "Discharge Packet Profile": 'http://thespierproject.org/fhir/StructureDefinition/spier-discharge-safety-packet'
define "Safety Referral Profile": 'http://thespierproject.org/fhir/StructureDefinition/spier-safety-referral'
define "Follow Up Appointment Profile": 'http://thespierproject.org/fhir/StructureDefinition/spier-follow-up-appointment'
define "Outreach Attempt Profile": 'http://thespierproject.org/fhir/StructureDefinition/spier-outreach-attempt'
define "Caring Contact Profile": 'http://thespierproject.org/fhir/StructureDefinition/spier-caring-contact'
define "Suicide Risk Episode Profile": 'http://thespierproject.org/fhir/StructureDefinition/spier-suicide-risk-episode'

define "Pathway Stage System": 'http://thespierproject.org/fhir/CodeSystem/spier-pathway-stage'
define "Risk Tier System": 'http://thespierproject.org/fhir/CodeSystem/spier-suicide-risk-tier'
define "Closure Reason Extension": 'http://thespierproject.org/fhir/StructureDefinition/episode-closure-reason'
define "Handoff Content System": 'http://thespierproject.org/fhir/CodeSystem/spier-handoff-content'
define "Handoff Content Extension": 'http://thespierproject.org/fhir/StructureDefinition/handoff-content-item'
define "Caring Contact Opt Out Extension": 'http://thespierproject.org/fhir/StructureDefinition/caring-contact-opt-out'

// ─── Helpers ─────────────────────────────────────────────────

/* Read a FHIR primitive's `.value` — `A.status.value = 'fulfilled'`,
 * `C.sent.value during …` — rather than comparing the primitive itself. The
 * bare form makes the translator insert a FHIRHelpers conversion, one overload
 * per FHIR type, and the publisher's Measure narrative anchors functions by
 * name: two overloads of one function render one anchor twice, a warning per
 * Measure page. `.value` is exactly what each overload returns.
 * tests/measureFhirHelpersOverloads.test.ts fails a second overload. */

/* Turning a FHIR choice-typed date into an Interval<DateTime>.
 *
 * These two functions are the whole of what the first compile of this file
 * caught (#212, 5 errors). Every site below used the fluent `.toInterval()`,
 * which reads well and does not exist for these signatures:
 *
 *   Could not resolve call to operator toInterval with signature
 *     (choice<FHIR.dateTime,FHIR.Period,FHIR.Timing,FHIR.instant>)   <- Observation.effective[x]
 *     (choice<FHIR.dateTime,FHIR.Period,FHIR.string,FHIR.Age,FHIR.Range>)  <- Procedure.performed[x]
 *
 * FHIRHelpers.ToInterval covers Period and the QICore-style narrowed choices,
 * not the full R4 choice for either element. So each branch is spelled out.
 *
 * A point in time becomes a degenerate interval [t, t] so that `during` behaves
 * the same whether a producer wrote effectiveDateTime or effectivePeriod —
 * which matters, because SPiER's own mappers write the former and other EHRs
 * write the latter. The branches that cannot yield an interval (Timing, string,
 * Age, Range) return null, and a null interval fails `during`, so those
 * resources drop out of the population rather than being silently counted.
 * That is the conservative direction for a quality measure. */
define function "Effective Interval"(
  value Choice<FHIR.dateTime, FHIR.Period, FHIR.Timing, FHIR.instant>
):
  case
    when value is FHIR.dateTime then
      Interval[(value as FHIR.dateTime).value, (value as FHIR.dateTime).value]
    when value is FHIR.instant then
      Interval[(value as FHIR.instant).value, (value as FHIR.instant).value]
    when value is FHIR.Period then
      FHIRHelpers.ToInterval(value as FHIR.Period)
    else null
  end

define function "Performed Interval"(
  value Choice<FHIR.dateTime, FHIR.Period, FHIR.string, FHIR.Age, FHIR.Range>
):
  case
    when value is FHIR.dateTime then
      Interval[(value as FHIR.dateTime).value, (value as FHIR.dateTime).value]
    when value is FHIR.Period then
      FHIRHelpers.ToInterval(value as FHIR.Period)
    else null
  end

/* ── A date with no time ──
 *
 * FHIR lets a dateTime stop at the day, the month or the year. Two rules decide
 * what such a date can prove, and packages/core/src/lib/recordMoment.ts states
 * the same two for the app:
 *
 *  1. A PERIOD's bounds are whole days. FHIR R4 says so for Period: one from
 *     2011-05-23 to 2011-05-27 runs from the start of the 23rd to the end of
 *     the 27th. CQL does not assume it. It calls 3pm on the 23rd neither inside
 *     nor outside that period, and a null drops the patient from the
 *     population. So every period is read through "Whole Days".
 *  2. An EVENT with no time counts only when the answer is the same whatever
 *     the time was. That is CQL's own comparison, and the windows below rely on
 *     it: a date and a time on the same day cannot be ordered, and two dates
 *     are compared as dates.
 *
 * Written out rather than using CQL's LowBoundary and HighBoundary, which
 * cql-execution does not implement. */
define function "First Instant"(t DateTime):
  if t is null then null
  else DateTime(
    year from t, Coalesce(month from t, 1), Coalesce(day from t, 1),
    Coalesce(hour from t, 0), Coalesce(minute from t, 0), Coalesce(second from t, 0), Coalesce(millisecond from t, 0),
    timezoneoffset from t
  )

define function "Last Instant"(t DateTime):
  case
    when t is null then null
    when month from t is null then "First Instant"(t) + 1 year - 1 millisecond
    when day from t is null then "First Instant"(t) + 1 month - 1 millisecond
    when hour from t is null then "First Instant"(t) + 1 day - 1 millisecond
    else "First Instant"(t)
  end

define function "Whole Days"(period Interval<DateTime>):
  if period is null then null
  else Interval["First Instant"(start of period), "Last Instant"(end of period)]

/* Every time an event could have happened, for asking whether it fell inside a
   period. Null in, null out, so an event with no date is in no period. */
define function "Possible Times"(t DateTime):
  if t is null then null
  else Interval["First Instant"(t), "Last Instant"(t)]

/* The most recent of several. Max cannot order a date and a time on one day, so
   it would answer by list order; here the timed one is chosen. */
define function "Latest Of"(times List<DateTime>):
  Last(
    (times T
      where T is not null
      return all Tuple { at: T, earliest: "First Instant"(T), furthest: "Last Instant"(T) }) X
      sort by earliest, furthest
  ).at

define "Reporting Period":
  "Whole Days"("Measurement Period")

define function ConformsTo(resource DomainResource, profileUrl String):
  exists (
    resource.meta.profile P
      where P.value = profileUrl
  )

/* A record entered in error is not believed. FHIR keeps it on the chart and says
   so in its status, so every define that reads one has to ask. */
define function EnteredInError(status String):
  status = 'entered-in-error'

/* A Communication is believed even when it was not made: an opt-out recorded on
   a contact marked not-done is a real opt-out. It counts as SENT only when it
   was. */
define function WasSent(status String):
  not (status in { 'entered-in-error', 'not-done', 'preparation' })

define function TaggedStage(resource DomainResource, stageCode String):
  exists (
    resource.meta.tag T
      where T.system.value = "Pathway Stage System"
        and T.code.value = stageCode
  )

/* The coded value of a CodeableConcept-valued extension, or null. */
define function ExtensionCode(resource DomainResource, extensionUrl String):
  singleton from (
    (resource.extension E where E.url.value = extensionUrl) X
      return (X.value as FHIR.CodeableConcept).coding[0].code.value
  )

define function BooleanExtension(resource DomainResource, extensionUrl String):
  singleton from (
    (resource.extension E where E.url.value = extensionUrl) X
      return (X.value as FHIR.boolean).value
  )

// ─── Shared cohort: the suicide-safer care episode ───────────
// Stage 7 is what gives every other measure a population. Without an episode
// there is no cohort and no index date, only loose observations.

define "Suicide Safer Care Episodes":
  [EpisodeOfCare] E
    where ConformsTo(E, "Suicide Risk Episode Profile")
      and not EnteredInError(E.status.value)
      and "Whole Days"(E.period) overlaps "Reporting Period"

define "Has An Active Suicide Safer Care Episode":
  exists "Suicide Safer Care Episodes"

define "Most Recent Episode":
  Last(
    "Suicide Safer Care Episodes" E
      sort by start of "Whole Days"(period)
  )

define "Most Recent Episode Days":
  "Whole Days"("Most Recent Episode".period)

define "Episode Closure Reason":
  ExtensionCode("Most Recent Episode", "Closure Reason Extension")

define "Episode Closed Administratively":
  "Episode Closure Reason" = "Administrative closure".code

define "Episode Closed As Deceased":
  "Episode Closure Reason" = "Deceased".code

// ─── Measure 1 — Positive screen → assessment ────────────────
// Screen and assessment are told apart by the pathway-stage tag, so the
// measure survives a site swapping one screening instrument for another.

define "Risk Concept Observations":
  [Observation: "Suicide risk level"] O
    where ConformsTo(O, "Risk Concept Profile")
      and O.status.value = 'final'

define "Screens In Period":
  "Risk Concept Observations" O
    where TaggedStage(O, "Identify possible risk".code)
      and "Whole Days"("Effective Interval"(O.effective)) during "Reporting Period"

define "Has A Suicide Risk Screen":
  exists "Screens In Period"

define "Positive Screens In Period":
  "Screens In Period" O
    where exists (O.interpretation I where exists (I.coding C where C.code.value = "Positive".code))

define "Has A Positive Screen":
  exists "Positive Screens In Period"

/* Tie-break: where a patient screened positive more than once in the period,
   the most recent positive screen is the index. Stated on the Measure too. */
define "Index Positive Screen Time":
  "Latest Of"("Positive Screens In Period" O return start of "Effective Interval"(O.effective))

define "Assessments In Period":
  "Risk Concept Observations" O
    where TaggedStage(O, "Clarify risk".code)

define "Positive Screen Assessed Within 24 Hours":
  "Has A Positive Screen"
    and exists (
      "Assessments In Period" A
        where start of "Effective Interval"(A.effective)
          during Interval[
            "Index Positive Screen Time",
            "Index Positive Screen Time" + 24 hours
          ]
    )

// ─── Measure 2 — Current risk level documented ───────────────
// Deliberately reads the Observation, not the episode-current-risk-tier
// extension: that extension is a denormalized cache for work-queue sorting
// and may be stale, so measuring it would measure the cache, not the care.

define "Risk Tier Documented During Episode":
  exists (
    "Risk Concept Observations" O
      where "Whole Days"("Effective Interval"(O.effective)) during "Most Recent Episode Days"
  )

// ─── Shared index event: the documented care transition ──────
// You cannot measure post-discharge follow-up without a discharge. Sites that
// have not adopted TL-009 / TL-030 therefore cannot compute the follow-up
// measures at all — a true finding about their pathway, not a measure gap.

/* Both return System.DateTime (`.value`), NOT the FHIR element. Communication.sent
 * is a FHIR.dateTime and DocumentReference.date a FHIR.instant, so returning the
 * elements made "Care Transition Dates" a List<Choice<FHIR.dateTime, FHIR.instant>>
 * — a type a Library output parameter cannot carry. IG Publisher 2.3.4 warned and
 * reported it as `Any`; 2.3.5 (R6-based) has no `Any` in its type enum, threw, and
 * published the Library WITHOUT ELM: "ELM generation failed ... Unknown FHIRTypes
 * code 'Any'". Keep every public define's type expressible as one FHIR type. */
define "Safety Handoffs In Period":
  [Communication] C
    where ConformsTo(C, "Safety Handoff Profile")
      and WasSent(C.status.value)
      and "Possible Times"(C.sent.value) during "Reporting Period"
    return C.sent.value

define "Discharge Packets In Period":
  [DocumentReference] D
    where ConformsTo(D, "Discharge Packet Profile")
      and not EnteredInError(D.status.value)
      and "Possible Times"(D.date.value) during "Reporting Period"
    return D.date.value

define "Care Transition Dates":
  "Safety Handoffs In Period" union "Discharge Packets In Period"

define "Has A Documented Care Transition":
  exists "Care Transition Dates"

/* The most recent transition in the period is the index for every
   post-transition window below. */
define "Index Transition Date":
  "Latest Of"("Care Transition Dates")

// ─── Measure 3 — Safety plan before discharge ────────────────

define "Safety Plans":
  [CarePlan] P
    where (ConformsTo(P, "Stanley Brown Profile") or ConformsTo(P, "Crisis Response Plan Profile"))
      and P.status.value in { 'active', 'completed' }

/* A plan is dated by period.start alone: when it came into effect. `created`
   is when the record was written, and is not read. A plan with no period never
   counts. SPiER's CarePlan mappers (and StanleyBrownQRToCarePlan) write
   period.start from the QuestionnaireResponse's `authored`. A start with no time
   is the beginning of that day, so a plan dated the day of the transition is in
   place for it. */
define "Safety Plan In Place Before Transition":
  "Has A Documented Care Transition"
    and exists (
      "Safety Plans" P
        where start of "Whole Days"(P.period) <= "First Instant"("Index Transition Date")
    )

/* Answerable only because TL-009 and TL-030 agreed on one content vocabulary:
   `safety-plan-copy` means the same thing on a handoff and on a packet.

   EVERY coding is read, not `coding[0]`: a content item that carries a site's
   local code first and SPiER's as a translation is still a copy of the plan.
   A coding with no system is accepted, as the TypeScript engine accepts it. */
define "Patient Copy Of Safety Plan Documented":
  "Has A Documented Care Transition"
    and exists (
      [DocumentReference] D
        where ConformsTo(D, "Discharge Packet Profile")
          and not EnteredInError(D.status.value)
          and "Possible Times"(D.date.value) during "Reporting Period"
          and exists (
            D.extension E
              where E.url.value = "Handoff Content Extension"
                and exists (
                  ((E.value as FHIR.CodeableConcept).coding) C
                    where (C.system is null or C.system.value = "Handoff Content System")
                      and C.code.value = "Safety plan copy".code
                )
          )
    )

// ─── Measure 4 — Lethal means counseling ─────────────────────

define "Lethal Means Counseling During Episode":
  exists (
    [Procedure] P
      where ConformsTo(P, "Lethal Means Counseling Profile")
        and P.status.value = 'completed'
        and "Whole Days"("Performed Interval"(P.performed)) during "Most Recent Episode Days"
  )

/* ── The exception, and why it is an exception rather than an exclusion ──

   Two ways an open episode can carry no means counseling without the ED
   having failed at anything (issue #324):

     psy / hosp / long / rehab  the patient was admitted or transferred to a
                                higher level of care. Means counseling belongs
                                at discharge to the community, so it is NOT YET
                                DUE — and when it comes due it is owed by the
                                receiving facility.
     aadvice                    the patient left before disposition. Terrence
                                Whitfield (patient-014) eloped at 02:35 while on
                                1:1 precautions: there was NO OPPORTUNITY.

   `denominator-exception` is the population FHIR defines for exactly this —
   removed from the denominator ONLY IF the numerator is not met. That
   conditionality is the whole reason not to use an exclusion here: a patient
   who WAS counseled before being transferred still counts as a pass rather
   than disappearing from the measure. An exclusion would forgive the transfer
   case unconditionally, which is also the shape a site could game.

   Read off Encounter.hospitalization.dischargeDisposition because that is
   where the signal already lives; nothing new had to be recorded to answer
   this. */
define "Deferring Discharge Dispositions": { 'psy', 'hosp', 'long', 'rehab', 'aadvice' }

/* The codes above mean these things in HL7's discharge-disposition system and
   nothing in particular anywhere else, so a local `psy` does not grant the
   exception. */
define "Discharge Disposition System": 'http://terminology.hl7.org/CodeSystem/discharge-disposition'

define "Episode Encounters":
  [Encounter] E
    where not EnteredInError(E.status.value)
      and "Whole Days"(E.period) overlaps "Most Recent Episode Days"

define "Transferred Or Left Before Means Counseling":
  exists (
    "Episode Encounters" E
      where exists (
        E.hospitalization.dischargeDisposition.coding C
          where C.system.value = "Discharge Disposition System"
            and C.code.value in "Deferring Discharge Dispositions"
      )
  )

// ─── Measure 5 — Follow-up timeliness ────────────────────────
// The appointment windows require status = fulfilled, not booked. A scheduled
// visit the patient never attended is not follow-up, and telling the two apart
// is exactly what TL-034 exists to do — which is why Stage 6 added no
// appointment-tracking resource: Appointment.status already carries it.

define "Excluded From Follow Up Measurement":
  "Episode Closed Administratively" or "Episode Closed As Deceased"

define "Outreach Attempts":
  [Communication] C
    where ConformsTo(C, "Outreach Attempt Profile")
      and WasSent(C.status.value)

/* Counts an ATTEMPT, not a successful contact: the attempt is what the care
   team controls. For a stricter reached-only variant, add a filter on the
   outreach-outcome extension — see the measurement page. */
define "Outreach Within 48 Hours Of Transition":
  "Has A Documented Care Transition"
    and exists (
      "Outreach Attempts" C
        where C.sent.value during Interval["Index Transition Date", "Index Transition Date" + 48 hours]
    )

define "Attended Follow Up Appointments":
  [Appointment] A
    where ConformsTo(A, "Follow Up Appointment Profile")
      and A.status.value = 'fulfilled'

define "Follow Up Visit Within 7 Days":
  "Has A Documented Care Transition"
    and exists (
      "Attended Follow Up Appointments" A
        where A.start.value during Interval["Index Transition Date", "Index Transition Date" + 7 days]
    )

define "Follow Up Visit Within 30 Days":
  "Has A Documented Care Transition"
    and exists (
      "Attended Follow Up Appointments" A
        where A.start.value during Interval["Index Transition Date", "Index Transition Date" + 30 days]
    )

// ─── Measure 6 — Caring contact adherence ────────────────────
// Opting out is correct behavior on the patient's part and correct behavior
// for the site to honor. Excluding rather than failing those patients is why
// the caring-contact-opt-out extension exists.

define "Caring Contacts":
  [Communication] C
    where ConformsTo(C, "Caring Contact Profile")
      and not EnteredInError(C.status.value)

define "Opted Out Of Caring Contacts":
  exists (
    "Caring Contacts" C
      where BooleanExtension(C, "Caring Contact Opt Out Extension") is true
  )

define "Excluded From Caring Contact Measurement":
  "Opted Out Of Caring Contacts" or "Excluded From Follow Up Measurement"

define "Caring Contact Within 30 Days":
  "Has A Documented Care Transition"
    and exists (
      "Caring Contacts" C
        where WasSent(C.status.value)
          and C.sent.value during Interval["Index Transition Date", "Index Transition Date" + 30 days]
    )

// ─── Measure 7 — Referral loop closure ───────────────────────
// Computable only because TL-017 is a ServiceRequest. A Communication records
// that a referral was SENT; sent-vs-completed is the entire measure.

define "Safety Referrals In Period":
  [ServiceRequest] R
    where ConformsTo(R, "Safety Referral Profile")
      and "Possible Times"(R.authoredOn.value) during "Reporting Period"

define "Valid Safety Referrals":
  "Safety Referrals In Period" R
    where R.status.value != 'entered-in-error'

define "Has A Suicide Safety Referral":
  exists "Safety Referrals In Period"

define "Referral Entered In Error":
  "Has A Suicide Safety Referral" and not exists "Valid Safety Referrals"

/* A referral withdrawn without an alternative arranged is a genuine loop
   failure, so `revoked` is NOT treated as success here. */
define "All Referrals Completed":
  exists "Valid Safety Referrals"
    and not exists (
      "Valid Safety Referrals" R
        where R.status.value != 'completed'
    )

// ─── Measure 8 — Reassessment on time ────────────────────────
//
// The only measure here whose window is DATA rather than a constant: the
// interval comes from PlanDefinition/SPiERReassessmentSchedule.
//
// ⚠️ This library does NOT read that PlanDefinition, and cannot usefully. The
// library is `context Patient`, so every retrieve is patient-scoped clinical
// data; a definitional resource is not reachable that way. #296 assumed
// otherwise. So the intervals are restated in ReassessmentIntervalDays below,
// and `npm run check:reassessment` asserts that this function, the TypeScript
// engine and the PlanDefinition all agree — three representations, one gate. If
// you change a number here, change it in the FSH too, and watch that gate go red
// first if you want to know it works.

/* The published per-tier cadence. Restated, not derived — see above.
 * A tier with no cadence returns null, and a null interval makes the numerator
 * unaskable, which is why those patients are a denominator EXCLUSION rather than
 * a miss. */
define function ReassessmentIntervalDays(tier String):
  case tier
    when 'high' then 7
    when 'moderate' then 14
    when 'low' then 30
    else null
  end

/* The risk tier recorded on a risk-concept Observation, as a plain code. */
define function RecordedTier(observation Observation):
  singleton from (
    ((observation.value as FHIR.CodeableConcept).coding) C
      where C.system.value = "Risk Tier System"
      return C.code.value
  )

define "Risk Assessments In Period":
  "Risk Concept Observations" O
    where "Whole Days"("Effective Interval"(O.effective)) during "Reporting Period"

/* The interval is measured between the last two TIMES, not the last two
 * records. One visit can record two risk levels at one instant, and a server may
 * list them in either order, so nothing below may depend on which comes last. */
define "Assessment Times":
  "Risk Assessments In Period" A
    return start of "Effective Interval"(A.effective)

define "Latest Assessment Time":
  "Latest Of"("Assessment Times")

/* When the clock started: the latest time strictly before the most recent. */
define "Preceding Assessment Time":
  "Latest Of"("Assessment Times" T where T < "Latest Assessment Time")

/* A patient needs assessments at TWO times before an interval exists. One
 * assessment is not a late reassessment; it is a patient who has not been
 * reassessed yet, and whether they are currently OVERDUE is a question for the
 * work queue rather than for a measure, which scores what happened. Two records
 * of one instant are one assessment for this purpose. */
define "Has A Reassessment Interval":
  "Preceding Assessment Time" is not null

/* Read off the EARLIER assessment: the interval a site owed is the one that
 * applied when the clock started, not the patient's tier today. A date with no
 * time on that same day cannot be ordered against it, so it is read as sharing
 * the time rather than dropped. */
define "Preceding Tiers":
  "Risk Assessments In Period" A
    where start of "Effective Interval"(A.effective) < "Latest Assessment Time"
      and (start of "Effective Interval"(A.effective) < "Preceding Assessment Time") is not true
    return RecordedTier(A)

/* Tie-break: where assessments sharing that time record different tiers, the
 * highest is the one that applied. Stated on the Measure too. */
define "Applicable Tier":
  case
    when 'imminent' in "Preceding Tiers" then 'imminent'
    when 'high' in "Preceding Tiers" then 'high'
    when 'moderate' in "Preceding Tiers" then 'moderate'
    when 'low' in "Preceding Tiers" then 'low'
    when 'no-risk' in "Preceding Tiers" then 'no-risk'
    else null
  end

define "Applicable Interval Days":
  ReassessmentIntervalDays("Applicable Tier")

/* Excluded, not failed: imminent risk is escalated rather than scheduled, and a
 * no-risk patient is off the pathway. Neither has a cadence to be late against,
 * and scoring them as misses would penalise correct escalation. */
define "Reassessment Not On A Published Cadence":
  "Has A Reassessment Interval"
    and ("Applicable Interval Days" is null or "Episode Closed Administratively")

define "Days Between Last Two Assessments":
  days between "Preceding Assessment Time" and "Latest Assessment Time"

define "Most Recent Reassessment Was On Time":
  "Has A Reassessment Interval"
    and "Applicable Interval Days" is not null
    and "Days Between Last Two Assessments" <= "Applicable Interval Days"
