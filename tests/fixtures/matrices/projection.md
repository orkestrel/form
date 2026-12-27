# Projection

How `readForm` projects a native `form` element's controls, constraints, live values, enablement, association, and later DOM changes into a `FormProjection` and a bound `FormBinding`.

## Reading

- Every rule row matches when every non-blank condition cell evaluates to `met`.
- The projected schema carries no `default`; `values` holds what each control held at the read.
- A refusal row answers every outcome with `refused` or `absent`, and `readForm` throws a `FormBindingError` coded `CONTROL` without writing to the page.
- A skipped row answers `result` with `skipped` and the remaining outcomes with `absent` because non-answer controls and unconstrained nameless controls declare no field.
- A field row splits its outcomes across `## Field mapping`, `## Required rule`, `## Answer state`, and `## Binding outcome`; rows in different tables write different outcome columns and never conflict.
- Every row holds today against the real implementation, so `today` stays blank.

## Axes

| column      | part      | from                                                                                          |
| ----------- | --------- | --------------------------------------------------------------------------------------------- |
| control     | condition | PROJECTION_AXES: native control markup kind, or `empty` for a form with no named controls     |
| population  | condition | PROJECTION_AXES: controls sharing the field name (`one`, `group`, or refusal populations)     |
| constraint  | condition | PROJECTION_AXES: native constraint attribute or custom validity (`plain` when unconstrained)  |
| value       | condition | PROJECTION_AXES: value state held by the control at the read                                  |
| enablement  | condition | PROJECTION_AXES: native enablement or ancestor state at the read                              |
| association | condition | PROJECTION_AXES: descendant, `form=` from outside, or nameless                                |
| moment      | condition | PROJECTION_AXES: read alone or a DOM change performed after binding opens                     |
| result      | outcome   | Whether `readForm` projects a `field`, skips the control (`skipped`), or throws (`refused`)   |
| field       | outcome   | Projected `FieldControl`, or `absent` when skipped or refused                                 |
| required    | outcome   | Whether `rule.required` repeats in the projected schema (`yes`, `no`, or `absent`)            |
| answer      | outcome   | How the answer appears across read and binding (`default`, `preserved`, `empty`, or `absent`) |
| bound       | outcome   | How `createForm` and `createFormBinding` behave on the projection                             |

## Refusals

| id           | control | population       | constraint                           | association            | result  | field  | required | answer | bound  | why                                                                                | state | today |
| ------------ | ------- | ---------------- | ------------------------------------ | ---------------------- | ------- | ------ | -------- | ------ | ------ | ---------------------------------------------------------------------------------- | ----- | ----- |
| projection-1 | month   | one              |                                      | descendant \| external | refused | absent | absent   | absent | absent | Refuses a `month` input because the binding does not admit it.                     | holds |       |
| projection-2 | week    | one              |                                      | descendant \| external | refused | absent | absent   | absent | absent | Refuses a `week` input because the binding does not admit it.                      | holds |       |
| projection-3 |         | duplicate        |                                      | descendant \| external | refused | absent | absent   | absent | absent | Refuses duplicate scalar controls sharing one field name.                          | holds |       |
| projection-4 |         | mixed            |                                      | descendant \| external | refused | absent | absent   | absent | absent | Refuses controls of different kinds sharing one field name.                        | holds |       |
| projection-5 |         | duplicate-choice |                                      | descendant \| external | refused | absent | absent   | absent | absent | Refuses duplicate choice values through `auditSchema`.                             | holds |       |
| projection-6 | empty   | empty            |                                      |                        | refused | absent | absent   | absent | absent | Refuses a form with no named answer controls because a schema needs a field.       | holds |       |
| projection-7 |         |                  | required \| bound \| step \| pattern | nameless               | refused | absent | absent   | absent | absent | Refuses a nameless control with a native constraint because `novalidate` hides it. | holds |       |

## Skipped controls

| id            | control | population | constraint | association            | result  | field  | required | answer | bound  | why                                                                  | state | today |
| ------------- | ------- | ---------- | ---------- | ---------------------- | ------- | ------ | -------- | ------ | ------ | -------------------------------------------------------------------- | ----- | ----- |
| projection-8  | output  | one        |            | descendant \| external | skipped | absent | absent   | absent | absent | Skips `output` elements because `isFormControl` does not admit them. | holds |       |
| projection-9  | button  | one        |            | descendant \| external | skipped | absent | absent   | absent | absent | Skips buttons and button-like inputs because they hold no answer.    | holds |       |
| projection-10 | text    | one        | plain      | nameless               | skipped | absent | absent   | absent | absent | Skips an unconstrained nameless control such as a presenting input.  | holds |       |

## Field mapping

| id            | control           | population   | association            | result | field    | why                                                                                    | state | today |
| ------------- | ----------------- | ------------ | ---------------------- | ------ | -------- | -------------------------------------------------------------------------------------- | ----- | ----- |
| projection-11 | text              | one          | descendant \| external | field  | text     | Projects a text input to a `text` field.                                               | holds |       |
| projection-12 | search            | one          | descendant \| external | field  | text     | Projects a search input to a `text` field.                                             | holds |       |
| projection-13 | email             | one          | descendant \| external | field  | text     | Projects an email input to a `text` field while leaving email validation native.       | holds |       |
| projection-14 | url               | one          | descendant \| external | field  | text     | Projects a URL input to a `text` field while leaving URL validation native.            | holds |       |
| projection-15 | tel               | one          | descendant \| external | field  | text     | Projects a telephone input to a `text` field.                                          | holds |       |
| projection-16 | password          | one          | descendant \| external | field  | password | Projects a password input to a `password` field with no schema default.                | holds |       |
| projection-17 | revealed-password | one          | descendant \| external | field  | password | Projects a text input with a password `autocomplete` token to a `password` field.      | holds |       |
| projection-18 | number            | one          | descendant \| external | field  | number   | Projects a number input to a `number` field.                                           | holds |       |
| projection-19 | range             | one          | descendant \| external | field  | number   | Projects a range input to a `number` field.                                            | holds |       |
| projection-20 | date              | one          | descendant \| external | field  | date     | Projects a date input to a `date` field.                                               | holds |       |
| projection-21 | time              | one          | descendant \| external | field  | time     | Projects a time input to a `time` field.                                               | holds |       |
| projection-22 | datetime-local    | one          | descendant \| external | field  | datetime | Projects a `datetime-local` input to a `datetime` field.                               | holds |       |
| projection-23 | color             | one          | descendant \| external | field  | color    | Projects a color input to a `color` field.                                             | holds |       |
| projection-24 | textarea          | one          | descendant \| external | field  | editor   | Projects a `textarea` to an `editor` field.                                            | holds |       |
| projection-25 | select-single     | one          | descendant \| external | field  | select   | Projects a single `select` to an open `select` field with nonblank option choices.     | holds |       |
| projection-26 | select-multiple   | one          | descendant \| external | field  | list     | Projects a `select[multiple]` to a `list` field.                                       | holds |       |
| projection-27 | checkbox          | one          | descendant \| external | field  | confirm  | Projects a lone checkbox to a `confirm` field.                                         | holds |       |
| projection-28 | checkbox          | group        | descendant \| external | field  | checkbox | Projects checkboxes sharing a name to a `checkbox` field labelled by their `fieldset`. | holds |       |
| projection-29 | radio             | one \| group | descendant \| external | field  | select   | Projects a radio group to a closed `select` field with one choice per radio.           | holds |       |
| projection-30 | hidden            | one          | descendant \| external | field  | text     | Projects a hidden input to a `text` field marked `hidden: true`.                       | holds |       |
| projection-31 | file              | one          | descendant \| external | field  | file     | Projects a file input to a `file` field carrying `multiple` and `accept`.              | holds |       |

## Required rule

| id            | control                                                                                                                                                                              | population   | constraint                                          | association            | required | why                                                                                     | state | today |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ | --------------------------------------------------- | ---------------------- | -------- | --------------------------------------------------------------------------------------- | ----- | ----- |
| projection-32 | text \| search \| email \| url \| tel \| password \| revealed-password \| number \| range \| date \| time \| datetime-local \| textarea \| select-single \| select-multiple \| radio | one \| group | required                                            | descendant \| external | yes      | Repeats `required` in the schema so blanks and empty lists are refused by the document. | holds |       |
| projection-33 | color \| checkbox \| hidden \| file                                                                                                                                                  | one \| group | required                                            | descendant \| external | no       | Leaves `required` out of the schema for `color`, checkboxes, `hidden`, and `file`.      | holds |       |
| projection-34 | none month \| week \| output \| button \| empty                                                                                                                                      | one \| group | plain \| bound \| step \| pattern \| type \| custom | descendant \| external | no       | Writes no `required` rule when the markup declares no `required` constraint.            | holds |       |

## Answer state

| id            | control                                         | population   | value        | association            | answer    | why                                                                                      | state | today |
| ------------- | ----------------------------------------------- | ------------ | ------------ | ---------------------- | --------- | ---------------------------------------------------------------------------------------- | ----- | ----- |
| projection-35 | none month \| week \| output \| button \| empty | one \| group | default      | descendant \| external | default   | Reads the markup value into `values` with no schema `default` and keeps it on binding.   | holds |       |
| projection-36 | none month \| week \| output \| button \| empty | one \| group | edited       | descendant \| external | preserved | Keeps a live value that differs from the markup across read and binding.                 | holds |       |
| projection-37 | none month \| week \| output \| button \| empty | one \| group | emptied      | descendant \| external | empty     | Keeps an emptied defaulted control empty across read and binding with no schema default. | holds |       |
| projection-38 | none month \| week \| output \| button \| empty | one \| group | bad          | descendant \| external | empty     | Emits no value, throws no refusal, and restores no markup default for bad input.         | holds |       |
| projection-39 | none month \| week \| output \| button \| empty | one \| group | blank-option | descendant \| external | empty     | Reads a selected empty-value option on a single `select` as no answer.                   | holds |       |
| projection-40 | none month \| week \| output \| button \| empty | one \| group | blank-text   | descendant \| external | empty     | Reads a whitespace-only string as no answer through `matchesAnswer`.                     | holds |       |

## Binding outcome

| id            | control                                                                                                                                                                              | population   | constraint                                 | value                                                   | enablement                                | association            | moment                             | bound            | why                                                                                   | state | today |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ | ------------------------------------------ | ------------------------------------------------------- | ----------------------------------------- | ---------------------- | ---------------------------------- | ---------------- | ------------------------------------------------------------------------------------- | ----- | ----- |
| projection-41 | none month \| week \| output \| button \| empty                                                                                                                                      | one \| group |                                            |                                                         | disabled-control \| disabled-fieldset     | descendant \| external |                                    | excluded         | Reads disabled controls with no schema `disabled` flag; the binding excludes them.    | holds |       |
| projection-42 | none month \| week \| output \| button \| empty                                                                                                                                      | one \| group | plain                                      |                                                         | enabled \| first-legend \| inert-ancestor | descendant \| external | at-read                            | active           | Opens and binds an unconstrained enabled, first-legend, or inert control cleanly.     | holds |       |
| projection-43 | none month \| week \| output \| button \| empty                                                                                                                                      | one \| group | plain                                      |                                                         | enabled \| first-legend \| inert-ancestor | descendant \| external | added-known \| removed             | active           | Keeps the bound form sound when a known-name control joins or leaves after the read.  | holds |       |
| projection-44 | none month \| week \| output \| button \| empty                                                                                                                                      | one \| group | bound \| step \| pattern \| type \| custom |                                                         | enabled \| first-legend \| inert-ancestor | descendant \| external |                                    | native-refusal   | Leaves bounds, step, pattern, type checks, and custom validity native on the control. | holds |       |
| projection-45 | color \| hidden                                                                                                                                                                      | one          | required                                   |                                                         | enabled \| first-legend \| inert-ancestor | descendant \| external |                                    | active           | Keeps `color` and `hidden` valid on submission because neither fails `required`.      | holds |       |
| projection-46 | checkbox \| file                                                                                                                                                                     | one \| group | required                                   | default                                                 | enabled \| first-legend \| inert-ancestor | descendant \| external |                                    | native-refusal   | Refuses unchecked required checkboxes and empty required files through native checks. | holds |       |
| projection-47 | checkbox \| file                                                                                                                                                                     | one \| group | required                                   | edited                                                  | enabled \| first-legend \| inert-ancestor | descendant \| external |                                    | active           | Admits checked required checkboxes and populated required files on submission.        | holds |       |
| projection-48 | text \| search \| email \| url \| tel \| password \| revealed-password \| number \| range \| date \| time \| datetime-local \| textarea \| select-single \| select-multiple \| radio | one \| group | required                                   | default \| emptied \| bad \| blank-option \| blank-text | enabled \| first-legend \| inert-ancestor | descendant \| external | at-read                            | document-refusal | Refuses unanswered required fields through the document's `required` rule.            | holds |       |
| projection-49 | text \| search \| email \| url \| tel \| password \| revealed-password \| number \| range \| date \| time \| datetime-local \| textarea \| select-single \| select-multiple \| radio | one \| group | required                                   | edited                                                  | enabled \| first-legend \| inert-ancestor | descendant \| external | at-read                            | active           | Accepts answered required fields when the control holds a live value at the read.     | holds |       |
| projection-50 | text \| search \| email \| url \| tel \| password \| revealed-password \| number \| range \| date \| time \| datetime-local \| textarea \| select-single \| select-multiple \| radio | one \| group | required                                   |                                                         | enabled \| first-legend \| inert-ancestor | descendant \| external | attribute-changed \| options-added | active           | Stays sound after revealing or hiding a password or adding options after the read.    | holds |       |
