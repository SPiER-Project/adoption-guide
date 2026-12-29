# The measure layer

A measure criterion lives in four places, and what ties each pair together —
plus why an exclusion and an exception are not interchangeable.

Moved out of `CLAUDE.md`, which keeps the commands and the rules and links
here for the reasoning. Every ⚠️ below is a defect that shipped: the paragraph
exists because something passed while checking nothing, or read correct-looking
and was false. See [`docs/internals/README.md`](README.md).

⚠️ **A measure change lands in FOUR places, and `tests/measures.test.ts` only ties
two of them together.** A population criterion lives in `ig/input/fsh/measure-and-share.fsh`
(the published definition), `ig/input/cql/SPiERSuicideSaferCareMeasures.cql` (the
portable statement, compiled by the IG Publisher) and `packages/core/src/lib/measures.ts`
(the executable reference implementation the app runs) — and if it changes
scoring, in `MeasureDashboard.tsx` too. `tests/measures.test.ts` asserts the FSH
criterion names and the TS implementations agree in both directions, and —
reading the generated Measure JSON, not the engine's derived specs — that every
group carries a declared measure-group code and a coded denominator and
numerator. (Those were `check:measures`' rules A–E until 2026-10-07. The
spec-based versions of C and D that already sat in the test file passed a group
with no code and a population coded outside measure-population, because the
specs fall back to the group id and drop codes they do not recognise.) The
publisher asserts the CQL compiles; and `tests/measuresCqlParity.test.ts`
asserts the CQL and the TypeScript compute the same answer.

⚠️ **Before that test, nothing compared what the two COMPUTE, and a planted
7→8-day change to the follow-up window in `measures.ts` passed every gate and
every test.** The test translates the CQL in-process with `@cqframework/cql` —
the same translator the IG Publisher bundles — executes it with `cql-execution`
over the 14 demo patients and a set of synthetic patients sitting on every
window edge (`tests/cql/boundaryPatients.ts`: day 7/8, 24h/25h, 48h/49h, each
cadence ±1 day), and compares every population of every Measure group per
patient. What it cannot see:

- **a disagreement no patient reaches.** It compares answers, not logic. A new
  criterion or window needs a boundary patient, and each boundary patient states
  what the TypeScript is designed to answer so a fixture that misses its edge
  fails as a fixture rather than agreeing on both engines.
- **a divergence in `KNOWN_DIVERGENCES`.** That ledger holds the real
  disagreements still open — five root causes, from an unprofiled risk-concept
  Observation (which the CQL ignores) to whole days versus elapsed time on the
  reassessment cadence. The safety-plan date was another until the mappers began
  writing `period.start` and both engines read only that. Each line is a patient the published
  measure and the dashboard score differently. It is exact both ways: a new
  divergence fails, and so does a line that has stopped diverging. Do not add a
  line without deciding which engine is wrong.
- **scoring.** It compares population membership; how exclusions and exceptions
  combine into a score lives only in `evaluateMeasure` (below).

⚠️ **The CQL reads a FHIR primitive's `.value`; it does not compare the primitive.**
`A.status = 'fulfilled'` makes the translator insert a FHIRHelpers `ToString`
overload, one per FHIR type, and the publisher's Measure narrative anchors
functions by name, so two overloads put one anchor on a page twice. That was
14 warnings across the 7 Measure pages until 2026-10-13.
`tests/measureFhirHelpersOverloads.test.ts` reads the translated ELM, where the
implicit calls are visible, and fails a second overload of any FHIRHelpers
function.

It needs the IG's `fhir.cqf.common` package in `~/.fhir/packages` (FHIRHelpers
and the FHIR model info), which SUSHI downloads — run `npm run copy-fhir` first.
A missing package fails the test; it never skips.

⚠️ **`denominator-exclusion` and `denominator-exception` are not
interchangeable, and the engine treats them differently on purpose (#324).** An
exclusion is removed outright — the case never belonged in the cohort. An
exception is removed **only if the numerator is not met**, so a patient who met
the criterion *and* the numerator stays in and counts as a pass. Consequences
worth knowing before adding either:

- the exception's count is `removedByException`, **not** the raw population
  flag. Tallying the flag would subtract a case that is still being scored, and
  the score can then exceed 100%.
- the numerator has to be resolved before the denominator can be, which is why
  `evaluateMeasure` computes it first.
- lethal-means counseling is the only exception in the set today: transfer to a
  higher level of care (not yet due) or departure before disposition (no
  opportunity), read off `Encounter.hospitalization.dischargeDisposition`.

⚠️ **The demo's narration and the demo's measures can disagree, and only one
test looks.** Patient-011's walkthrough said "Lethal-means counseling delivered
and documented" while her scenario carried no Procedure, so the dashboard scored
her a *miss* on a step her own chart calls completed — for as long as the ED
scenario had existed. `measures.narration.test.ts` gates it from both ends: a
narrated-completed step must reach the numerator it claims, and **any** measure
miss for a patient who has a `walkthrough` must be written down in
`EXPLAINED_MISSES` with a reason. That allowlist is empty today, which is the
finding — every remaining miss among the ED patients is a pass, an exclusion or
an exception. It does NOT assert that a step materializes every resource type it
names: 21 completed steps name a SPiER-profiled type with no artifact behind it,
which is filed separately.


⚠️ **A safety plan is dated by `CarePlan.period.start`, and nothing else.**
"Safety Plan In Place Before Transition" asks when the plan came into effect,
which is `period`; `created` is when the record was written. The CQL always read
`start of P.period`, while `measures.ts` fell back to `created` (and then to
`date`, which CarePlan does not have), and the CarePlan mappers wrote neither
element. So the dashboard counted every demo safety plan that the published
measure missed, and **no plan the app itself saved could meet the criterion on
either engine**. Now the shared CarePlan factory writes `period.start` and
`created` from the response's `authored`, `StanleyBrownQRToCarePlan.fml` writes
the same and the golden file carries both, and the Stanley-Brown and CRP
profiles require `period.start` (the validator rejects a plan without one). The
TypeScript reads `period.start` only. `measures.test.ts` holds both halves: a
plan with `created` alone misses, and a plan from `generateCarePlan` counts.

⚠️ **A record's status is part of every criterion that reads it.** Until
2026-12-22 a caring contact entered in error passed its measure on both engines,
so the parity test agreed and saw nothing. Both now ask two questions, written
once each: is the record believed (`EnteredInError` in the CQL, `isRetracted` in
`standing.ts`), and did the act happen (`WasSent`, `isStanding`). An opt-out on a
contact marked `not-done` is believed and still excludes. Neither engine follows
`derivedFrom` from a retracted form to a result left `final`; the pathway
evaluator does, so for that chart the measures and the chart can differ.

⚠️ **No answer may depend on the order a server lists records in.** Until
2026-12-22 the reassessment measure paired the last two *records*, sorted by
date, so two risk levels recorded at one instant were settled by list order. The
parity test agreed on most of that because it hands both engines the same list,
and disagreed on one case no patient reached: with nothing but tied assessments,
the CQL excluded the patient and `measures.ts` scored a miss. Both now pair the
last two *times*, and where the earlier assessments tie, the highest tier sets the
interval. The parity test also reverses every patient's records and fails an
answer that moves. It does not cover two episodes starting at one instant, which
no patient has. The chart follows the same rule since 2026-12-23 (`tierHistory`
in `pathwayEvaluation.ts`), and `tests/recordOrder.test.ts` holds the chart and
the caseload row to it.

⚠️ **A date with no time is not midnight.** Until 2026-12-23 `measures.ts` read
`2026-07-10` as midnight UTC, and the CQL compared it as CQL does, which answers
null when a date meets a time on the same day. Both were wrong about episodes,
which this app dates with no time: the published CQL missed every risk level
recorded on the day an episode opened, and neither engine counted care given on
the day it closed. The two rules are now written once on each side, in
`recordMoment.ts` and above `"First Instant"` in the CQL:

- a **period** covers its whole days, which FHIR R4 defines for Period. Read a
  period through `periodSpan` or `"Whole Days"`, never by its raw bounds;
- an **event** with no time counts only when the answer is the same whatever the
  time was. Two dates are compared as dates.

Three things to know before changing either:

- `Max` over dates of mixed precision answers by list order in CQL. Use
  `"Latest Of"` and `latestMoment`, which choose the timed record;
- `cql-execution` has no `LowBoundary` or `HighBoundary`, and a define that uses
  one evaluates to nothing rather than failing;
- a day is a day in the time zone the code runs in, on both engines.

An event dated today with no time is outside a reporting period that ends now,
because it may not be over. It is counted from the next day.
