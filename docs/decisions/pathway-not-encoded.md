# What the Suicide Safer Care Pathway deliberately does not encode

**Decided:** 2026-09 (PR [#454](https://github.com/SPiER-Project/adoption-guide/pull/454),
which published the pathway as a PlanDefinition; the plan is
[`plans/suicide-safer-care-pathway.md`](../plans/suicide-safer-care-pathway.md)
and the source diagram is transcribed in
[`reference/suicide-safer-care-pathway-spec.md`](../reference/suicide-safer-care-pathway-spec.md)).
**Rule, as published:** Care Pathway § *What is deliberately not encoded*.

## The principle

A published protocol must not encode what is not settled. Three things the
source diagram states are absent from the artifact, each blocked on an open
clinical question; a fourth is published as prose and no interval.

## Step-down criteria

The diagram's de-escalation rule combines a "No"-answer streak, a
milestone-event window, a minimum time in tier and psychiatric-consultant
agreement — and the streak length is asymmetric (30 days at low and moderate,
90 at high) in a way nobody has confirmed is intentional. Publishing it would
tell a site to de-escalate risk on an unreviewed rule. The tier branch
carries no step-down actions at any tier.

## Milestone events

The diagram's list is explicitly open-ended ("include, but are not limited
to"), so there is no closed vocabulary to publish. A partial code system would
read as a complete one, and a consumer would treat an event outside it as not
a milestone.

## A "historical" tier

`SPiERSuicideRiskTier` has no `historical` code. Verification against the
published C-SSRS found that the response pattern the diagram calls Historical —
behavior endorsed lifetime-only — is scored **Moderate** by the instrument
itself; the fourth tier is structure layered on top of the instrument. Whether
it belongs as an orthogonal history flag rather than an ordinal tier is open,
and until it is answered the tier set stays as the instruments define it.

## Frequency of patient contact

The diagram gives frequency of patient contact as a row separate from
reassessment cadence, with values that coincide at the higher tiers and
diverge at the lower ones. Whether that is one rule or two is an open
question, so the pathway publishes the obligation as prose on the clinician
guidance step and no interval.

## `no-risk`

The tier branch omits it: a no-risk patient is not on the pathway at all.

## Provisional: the imminent tier

**Decided:** 2026-12-22, ahead of clinical review. Until then the branch omitted
`imminent` too, on the ground that such a patient is in active escalation rather
than on a routine protocol.

Leaving it out did not keep the question open. The app had to show something,
and it borrowed the high-risk group: a chart whose BSSA said "send to the
emergency department; do not leave alone" led with a safety plan, and an acute
positive ASQ led with another questionnaire. So the tier now has a group. Its
first step is *do not leave the patient alone; get an emergency evaluation now*,
in words SPiER already published (the BSSA's emergency disposition and the
tier's own definition). The high-risk obligations follow. There is no
reassessment step, because the schedule still states no interval for this tier.

**To confirm with a clinician.** Each of these is SPiER's proposal, not a
settled rule:

- [ ] **The first action.** Is "do not leave the patient alone; get an emergency
      evaluation" right in every setting, including primary care?
- [ ] **What follows it.** Do the high-risk obligations still apply at imminent
      risk, or does emergency care replace them?
- [ ] **An acute positive ASQ.** Is it imminent risk, or sometimes high? The
      crosswalk row (`ASQDispositionToRiskTier`) is still pending sign-off, and
      the app now leads with the emergency step on the strength of it.
- [ ] **When the step stops being due.** SPiER records no emergency evaluation,
      so today only a later result at a different tier clears it. A patient who
      was transferred, or who left before being seen, keeps it; and a later
      negative *screen* clears it, by the open question in
      `packages/core/src/lib/pathwayEvaluation.ts` about which tier counts.

If the answers differ, the group is in
`ig/input/fsh/suicide-safer-care-pathway.fsh`, the screen rule is in
`packages/core/src/lib/pathwayEvaluation.ts`, and `check:pathway` rule (h) holds
the group's first step.

## Why the cadence is referenced and never restated

Each tier group reaches its reassessment interval by `definitionCanonical` to
`SPiERReassessmentSchedule`; there is no `timingDuration` and no numeric
interval anywhere in the pathway artifact. This is not tidiness. The per-tier
interval is already stated three times — in that PlanDefinition, in the app
that derives due dates from it, and in the measure CQL that scores against it —
and a drift gate holds those three in agreement (`check:reassessment`). A
fourth statement, in a document nothing compares against, is exactly the
failure that gate was built to prevent, so a second gate (`check:pathway`)
fails the build if one appears in the pathway. Both gates are described in
[`../internals/measures.md`](../internals/measures.md) and CLAUDE.md.

## What would reopen it

Clinical review of the imminent tier, or confirming (or correcting) the
step-down asymmetry; a closed
milestone vocabulary; a decision on whether "historical" is a flag or a tier;
or a ruling that contact frequency and reassessment cadence are one rule.
