// Questionnaire initial repeats
//
// How many EMPTY occurrences of a repeating group a filler shows before the
// user adds any: the numbered blank lines a paper form prints. The Stanley-Brown
// Safety Plan is the first user — three warning-sign lines, two people and two
// places for distraction, and so on — with an "add another" under each.
//
// ⚠️ Not `questionnaire-minOccurs`. That standard extension is a VALIDATION
// rule: a conforming filler refuses to submit until that many occurrences are
// answered. The paper form prints three lines; it does not require three
// answers. SPiER's filler honours this extension by seeding the form with
// empty rows (packages/core/src/lib/initialRepeats.ts).

Extension: QuestionnaireInitialRepeats
Id: questionnaire-initial-repeats
Title: "Questionnaire Initial Repeats"
Description: "On a repeating Questionnaire group: how many empty occurrences a filler should show when the form opens, as the numbered blank lines on the paper form do. A layout hint only. Unlike questionnaire-minOccurs, it does not require any occurrence to be answered, and the user can still add more."
* ^status = #draft
* ^experimental = true
* ^context[+].type = #element
* ^context[=].expression = "Questionnaire.item"
// integer, as questionnaire-minOccurs is, so both read as `valueInteger`.
* value[x] only integer
