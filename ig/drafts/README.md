# `ig/drafts/`: sources the IG does not publish

SUSHI and the IG Publisher never read this folder. A map or CQL library being
worked on can live here without touching the published IG.

## The instrument → risk-tier translations

Nine tables that say which shared suicide-risk tier each instrument's result
means. **The IG published them until 2026-12-30 and does not now**, because every
row is a clinical-equivalence claim and none has sign-off. The IG publishes the
tier and leaves the translation to the adopting site
([Harmonization status](../input/pagecontent/harmonization-and-limitations.md)).

⚠️ **They are not idle.** Both apps, the CDS service and the mock EHR derive every
translated tier from them (`packages/core/src/lib/conceptCrosswalk.ts` and
`riskConcept.ts`), so a changed row changes what a clinician is shown.

| Instrument | Table | Shape |
|---|---|---|
| ASQ | `ConceptMap-ASQDispositionToRiskTier.json`, `ASQResultToSuicideRiskConcept.fml` | coded result |
| C-SSRS | `ConceptMap-CSSRSRiskLevelToRiskTier.json`, `CSSRSRiskLevelToSuicideRiskConcept.fml` | coded result |
| BSSA | `ConceptMap-BSSADispositionToRiskTier.json` | coded result |
| PSS-3 | `ConceptMap-PSS3ResultToRiskTier.json` | coded result |
| CAMS overall risk | `ConceptMap-CAMSOverallRiskToRiskTier.json` | coded rating |
| PHQ-9 item 9 | `PHQ9Item9ToSuicideRiskConcept.fml` | score |
| SBQ-R total | `SBQRTotalScoreToSuicideRiskConcept.fml` | score |

The map from the tier to LOINC (`crosswalk-tier-to-loinc.fsh`) stays in the IG: it
translates SPiER's own vocabulary and interprets no instrument. Which kind of map
suits which result: [`crosswalk-kinds.md`](../../docs/decisions/crosswalk-kinds.md).

### What the clinical review has to settle

Each row's own reasoning is its `comment`. Beyond those:

- **ASQ, first: acute positive → imminent.** The pathway leads with an emergency
  evaluation at imminent risk, so this row decides what a clinician is told after
  an acute positive ASQ (`docs/decisions/pathway-not-encoded.md`, "Provisional: the
  imminent tier"). The positive rows are `relatedto` because one ASQ result cannot
  tell moderate from high.
- **C-SSRS.** Nothing maps to `imminent`: the C-SSRS tops out at `high`, and that
  boundary is a clinical decision the form cannot make, which is why `high` is
  `relatedto`. The item-to-level ladder itself was checked against two published
  sources ([the pathway spec](../../docs/reference/suicide-safer-care-pathway-spec.md),
  "Published-instrument verification"). That is not sign-off on these rows.
- **PSS-3.** It screens and does not stratify; its own tip sheet asks for a second
  tool after a positive.
- **BSSA.** The tiers are proposed from its disposition definitions.
- **CAMS.** A collaborative process with no published stratification of the rating,
  so every row is `wider`, a clinician can override it, and nothing maps to
  `imminent`.

### Undecided: sources the maps should perhaps refuse

The maps translate whatever they are given, and a caller has to filter first.
SPiER's app does.

- **A retracted source.** The output is always `status: final`, so an
  `entered-in-error` screen becomes a live tier.
- **No usable value.** A source with no score yields a concept with no tier. An
  unknown ASQ code or an out-of-range item 9 yields one marked `POS` with no tier.
- **No profile claim.** The output carries no `meta.profile`, and SPiER's measures
  count only Observations that claim the risk-concept profile.

### Checks

| Check | Covers |
|---|---|
| `npm run check:crosswalk` | every code in the tables is real, every result has a tier, and the app emits every code |
| `node scripts/check-fml.mjs` | the `.fml` files parse |
| `node scripts/check-risk-maps.mjs` | runs the four `.fml` maps over every score and result and compares them with the app |

Neither the HL7 validator job nor the IG Publisher reads these files any more, so
element-level conformance of a ConceptMap here is not checked. matchbox 5.0.3 was
last run by hand on 2026-12-22 and agreed with the app on all 27 scores and results.

### Publishing them again

Move the `.fml` files to `ig/input/resources/maps/`, write each ConceptMap back as
FSH, give each a rule in `scripts/build-ig-groups.mjs`, point
`conceptCrosswalk.ts` and the checks at the new place, and link them from the
Harmonization and Instruments pages. Authoring rules for `.fml` are in
[the maps README](../input/resources/maps/README.md).
