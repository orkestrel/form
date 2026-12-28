# Sentence

Which failure words a bound field shows in feedback and summary, and how many times they stand, across each word source and failure.

## Reading

- Every rule row matches when every non-blank condition cell evaluates to `met`.
- The scene holds one numeric control and its bound `Form` with feedback and summary destinations.
- `words` names the text shown in both feedback and summary: `sentence` is `FieldBase.message`, `override` is `FormOptions.messages`, `default` is `RULE_MESSAGES`, `native` is the platform's own copy, `override-and-native` pairs `FormOptions.messages` with native constraint copy, `default-and-native` pairs `RULE_MESSAGES` with native constraint copy, and `own` is the message supplied by `custom`, `invalidate`, or authored custom validity.
- `times` counts how many entries stand in both feedback and summary (`one` or `two`).
- Every row holds today against the real implementation, so `today` stays blank.

## Axes

| column  | part      | from                                                                            |
| ------- | --------- | ------------------------------------------------------------------------------- |
| source  | condition | SENTENCE_AXES: where rule copy comes from (`message`, `messages`, or `default`) |
| failure | condition | SENTENCE_AXES: what failed on the field or its control                          |
| words   | outcome   | Which text stands in both feedback and summary                                  |
| times   | outcome   | How many entries stand in both feedback and summary (`one` or `two`)            |

## Refusal copy

| id         | source              | failure                                            | words               | times | why                                                                                                         | state | today |
| ---------- | ------------------- | -------------------------------------------------- | ------------------- | ----- | ----------------------------------------------------------------------------------------------------------- | ----- | ----- |
| sentence-1 | message             | one-rule \| two-rules \| native \| rule-and-native | sentence            | one   | A field sentence replaces every named rule and native constraint, and stands one time.                      | holds |       |
| sentence-2 | messages            | one-rule                                           | override            | one   | A form override replaces the single failed named rule's default copy.                                       | holds |       |
| sentence-3 | messages            | two-rules                                          | override            | two   | Without a field sentence, both failed named rules report their form overrides in rule order.                | holds |       |
| sentence-4 | default             | one-rule                                           | default             | one   | With neither a field sentence nor a form override, one failed named rule uses `RULE_MESSAGES`.              | holds |       |
| sentence-5 | default             | two-rules                                          | default             | two   | With neither a field sentence nor a form override, both failed named rules report `RULE_MESSAGES` in order. | holds |       |
| sentence-6 | messages \| default | native                                             | native              | one   | A lone uncovered native failure keeps platform copy when the field declares no sentence.                    | holds |       |
| sentence-7 | messages            | rule-and-native                                    | override-and-native | two   | A failed named rule uses its form override beside the uncovered native constraint's separate copy.          | holds |       |
| sentence-8 | default             | rule-and-native                                    | default-and-native  | two   | A failed named rule uses `RULE_MESSAGES` beside the uncovered native constraint's separate copy.            | holds |       |
| sentence-9 |                     | custom \| invalidate \| authored                   | own                 | one   | `custom`, `invalidate`, and authored custom validity each keep their own words regardless of `source`.      | holds |       |
