# Stanley-Brown Safety Plan

## Provenance

A six-step collaborative safety plan — the field's most widely used
safety-planning intervention. SPiER's form is built on the authors' current
form, dated **05-02-2024**, in its order and its words.

⚠️ Until 2026-12-01 SPiER carried a **seventh** step ("the one thing most
important to me and worth living for"), which appears on no edition of the form
in this folder. The authors require the form unchanged, so it was removed with
the 2.0.0 rebuild; the `reason-for-living` section code remains, because the
Crisis Response Plan uses it.

| | |
|---|---|
| **Authors** | Barbara Stanley, PhD and Gregory K. Brown, PhD (2008, 2021) |
| **Clinical source of truth** | `references/original-forms/Stanley-Brown-Safety-Plan-05-02-2024.pdf` (the current form) · [suicidesafetyplan.com](https://www.suicidesafetyplan.com). The 8-6-21 form beside it is kept for history. |
| **Licensing** | ⚠️ **Written permission from the authors is required to use the form in an electronic medical record**, or to change it. Individual use of the paper form is permitted; an EHR integration built from this material is exactly the case the notice covers. **No licensing-audit memo is on file** under [#64](https://github.com/SPiER-Project/adoption-guide/issues/64) and **SPiER has filed no such permission**, so an adopting system must obtain its own before deploying this. The full statement is on the `AdministerStanleyBrown` ActivityDefinition's `copyright`. |

## What's in this folder

| File | What it is |
|---|---|
| `stanley-brown-questionnaire.json` | The FHIR R4 Questionnaire (2.0.0) — the six steps as groups, every numbered line of the form its own repeating group (see *Field structure* below) |
| `Hybrid_CarePlan.json` | A hand-authored CarePlan template embedding the safety text directly in activity descriptions. Kept for reference; the conformance target is the `SPiERStanleyBrownSafetyPlan` profile |
| `docs/instruments/Stanley-Brown/docs/data-mapping.md` | A pointer at the StructureMap, the runtime mapper and the golden file that hold the QR→CarePlan transformation, plus the reasoning for embedding the text rather than referencing the response |
| `references/original-forms/` | The current form (05-02-2024) and the 8-6-21 form it replaced |
| `references/specs/Stanley_Brown_NY_CCBHC_Dashboard_DataDictionary_v3.xlsx` | Mapping between the clinical fields and the NY CCBHC dashboard / EHR reporting requirements |

Everything about the FHIR shapes is in
[`ig/input/fsh/stanley-brown.fsh`](../../../ig/input/fsh/stanley-brown.fsh): the
`SPiERStanleyBrownSafetyPlan` CarePlan profile, which declares all six steps
as **named slices** on `activity.detail.code` — so the section codes are
readable off the profile — plus the `AdministerStanleyBrown`
ActivityDefinition with its stage membership and licensing, and the example
CarePlan. The transformation is declared in
[`ig/input/resources/maps/StanleyBrownQRToCarePlan.fml`](../../../ig/input/resources/maps/StanleyBrownQRToCarePlan.fml)
and executed by `packages/core/src/lib/carePlanMappers/stanleyBrown.ts`.

## Field structure

Built to an EHR field structure prepared for the authors' review. Each rule is
held by a test or a gate, named in brackets.

- **The form's six steps, in its order, under its headings**, word for word
  from the 05-02-2024 PDF. The step headings are also the CarePlan's activity
  titles [`stanleyBrown.test.ts`].
- **Every numbered line is its own field**, not one text box per step. A line
  is one occurrence of a repeating group, so the fields that belong together
  stay together:
  - Step 3 keeps **people** (Name / Contact) and **places** (Place / Address) apart;
  - Step 5 has the **professional or service** (Name / Phone / Emergency
    Contact), the **emergency department** (name / address / phone) and the
    **crisis line**, each its own group.
- **The form's blank lines show when it opens** (three warning signs, three
  coping strategies, two people and two places, three people, two
  professionals, one emergency department, one crisis line, two safety steps),
  and **"Add another" under every list** takes more. The count is the SPiER
  extension `questionnaire-initial-repeats`, not `questionnaire-minOccurs`,
  which would make every line required [`stanleyBrownSheet.test.ts`].
- **Nothing is pre-filled**: no crisis number or resource is written into the
  plan. Resources the clinician wants to discuss belong to the conversation,
  and the ActivityDefinition says so [`stanleyBrown.test.ts`].
- **The authors' notice goes everywhere the plan goes**: at the foot of the
  form, in `CarePlan.description` (fixed by the profile), under the plan in both
  apps, and at the foot of the printed sheet.
- **Print** on the tool's page prints the plan laid out as the PDF is, in its
  colours, blank lines included, so an empty plan prints as the paper form. The
  authors' wordmark is not reproduced.

## Section coding

Each step is identified by a **SPiER-local** section code from
`http://thespierproject.org/fhir/CodeSystem/safety-plan-section`, **shared with
the Crisis Response Plan**, four of whose five sections are Stanley-Brown steps.
Every use is tagged `no-standard-binding`. At *document* level the CarePlan
carries the one real standard code that applies: LOINC `87626-8` *Suicide
prevention note*, in `CarePlan.category`.

The canonical definition — including the exhaustive LOINC 2.82 search showing
that no published concept exists at this granularity — is
[`ig/input/fsh/safety-plan-section.fsh`](../../../ig/input/fsh/safety-plan-section.fsh).

> ### ⚠️ Retracted: the former "Clinical Mapping Audit Table (LOINC)"
>
> Until 2026-08-05 this README published an audit table asserting seven LOINC
> codes for these steps — `76689-1`, `76690-9`, `76691-7`, `76692-5`,
> `76693-3`, `76694-1` and `81344-4` — under the heading *"The following LOINC
> codes have been mapped … for semantic interoperability"*, with invented
> display names.
>
> **That table was wrong and the verification it implied never happened.** The
> six `766xx-x` codes do not exist in LOINC. `81344-4` does exist, but means
> *"Healthcare agent authority to inspect and disclose mental and physical
> health information Narrative - Reported"* — so a receiving system would have
> read reasons-for-living content as healthcare-agent disclosure authority.
>
> The table is recorded here rather than silently deleted because its false
> assurance is *why* the codes survived for months: they were copied onward from
> this file into `Hybrid_CarePlan.json`, the CRP README, the runtime CarePlan
> mappers and the data-element catalog. See
> [#220](https://github.com/SPiER-Project/adoption-guide/issues/220). **Do not
> reintroduce codes to this repo on the strength of an in-repo table** — verify
> against LOINC.

## Informational — not stated by any artifact

**Sharing the plan across settings needs a Consent.** The safety plan is exactly
the kind of content a receiving organization may not be entitled to by default;
see [`docs/best-practices/strategy-consent.md`](../../best-practices/strategy-consent.md)
and [`docs/best-practices/consent-vs-ds4p.md`](../../best-practices/consent-vs-ds4p.md).

**Alignment with US Core and HL7 eCarePlan is an aim, not a claim.** The profile
does not declare a dependency on either. ⚠️ An earlier revision of the CarePlan
mappers asserted US eCare Plan profile canonicals that SPiER does not conform
to; those were replaced with SPiER's own
([#265](https://github.com/SPiER-Project/adoption-guide/issues/265)).
