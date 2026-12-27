# Presentation

What each element holds after the `presentations` map of a `FormBinding` changes and the binding projects again.

## Reading

- Every rule row matches when every non-blank condition cell evaluates to `met`.
- The scene holds two controls, `port` and `dock`, and two elements, `first` and `second`. `port` maps to `first` at construction, except where `pair` is `added`. `dock` maps to `second` only where `pair` is `swapped`.
- Each outcome reads one element: `authored` returns `aria-invalid`, `aria-describedby` exactly, and the ID too where the element presents nothing; `cleared` holds the authored description tokens and no `aria-invalid`; `refused` holds `aria-invalid="true"` and the feedback token of the one field the element presents; every other state reads `stale`.
- Where nothing is authored, a cleared element and an authored element hold the same attributes, and the outcome reads `authored`.
- A row that leaves an outcome blank says nothing about that element; every matching row fires, and rows that disagree on an outcome fail the static conflict check.
- Every row holds today against the real implementation, so `today` stays blank.

## Axes

| column   | part      | from                                                                                                       |
| -------- | --------- | ---------------------------------------------------------------------------------------------------------- |
| pair     | condition | PRESENTATION_AXES: the change to the map after construction                                                |
| control  | condition | PRESENTATION_AXES: what `port` does in the same step                                                       |
| field    | condition | PRESENTATION_AXES: whether the document refuses the fields                                                 |
| authored | condition | PRESENTATION_AXES: the attributes the page wrote, `loose` with whitespace that a token list normalizes     |
| element  | condition | PRESENTATION_AXES: a plain element, a control of the same form, or an input outside the form               |
| destroy  | condition | PRESENTATION_AXES: `never`, `before` the change, `undrained` before a projection reads it, or `after` that |
| first    | outcome   | The element that presents `port` at construction                                                           |
| second   | outcome   | The element that replaces or trades places with `first`                                                    |
| native   | outcome   | The control `port`                                                                                         |
| link     | outcome   | The element that the summary link of the control's field resolves to                                       |

## Destroyed binding

| id             | destroy                      | first    | second   | native   | link   | why                                                                      | state | today |
| -------------- | ---------------------------- | -------- | -------- | -------- | ------ | ------------------------------------------------------------------------ | ----- | ----- |
| presentation-1 | before \| undrained \| after | authored | authored | authored | absent | A destroyed binding returns every element, whenever the mapping changed. | holds |       |

## Control

| id             | control          | field   | authored       | destroy | native   | why                                                                              | state | today |
| -------------- | ---------------- | ------- | -------------- | ------- | -------- | -------------------------------------------------------------------------------- | ----- | ----- |
| presentation-2 | leaves           |         |                | never   | authored | A control that leaves the form returns to the page.                              | holds |       |
| presentation-3 | stays \| renamed | refused |                | never   | refused  | A control holds its own field's feedback with or without a presenting element.   | holds |       |
| presentation-4 |                  | valid   | bare           | never   | authored | A valid field shows nothing.                                                     | holds |       |
| presentation-5 | stays \| renamed | valid   | plain \| loose | never   | cleared  | A valid field withholds the authored refusal and keeps the authored tokens.      | holds |       |
| presentation-6 | disabled         |         | bare           | never   | authored | A disabled control shows nothing.                                                | holds |       |
| presentation-7 | disabled         |         | plain \| loose | never   | cleared  | A disabled control withholds the authored refusal and keeps the authored tokens. | holds |       |

## First element

| id              | pair                | control          | field   | authored       | element           | destroy | first    | why                                                                         | state | today |
| --------------- | ------------------- | ---------------- | ------- | -------------- | ----------------- | ------- | -------- | --------------------------------------------------------------------------- | ----- | ----- |
| presentation-8  | unchanged \| added  | stays \| renamed | refused |                |                   | never   | refused  | A mapped element holds the feedback, whenever its pair entered the map.     | holds |       |
| presentation-9  |                     |                  | valid   | bare           |                   | never   | authored | A valid field shows nothing.                                                | holds |       |
| presentation-10 | unchanged \| added  | stays \| renamed | valid   | plain \| loose |                   | never   | cleared  | A mapped element of a valid field withholds the authored refusal.           | holds |       |
| presentation-11 | unchanged \| added  | disabled         |         | bare           |                   | never   | authored | A disabled control shows nothing through its element.                       | holds |       |
| presentation-12 | unchanged \| added  | disabled         |         | plain \| loose |                   | never   | cleared  | A disabled control stays mapped, so the authored refusal stays withheld.    | holds |       |
| presentation-13 | swapped             |                  | refused |                |                   | never   | refused  | The element presents `dock` alone after the trade.                          | holds |       |
| presentation-14 | swapped             |                  | valid   | plain \| loose |                   | never   | cleared  | The element presents a valid `dock` after the trade.                        | holds |       |
| presentation-15 | removed \| replaced |                  |         |                | plain \| external | never   | authored | An element whose mapping ended returns to the page.                         | holds |       |
| presentation-16 | removed \| replaced |                  |         | bare           | control           | never   | authored | An element whose mapping ended presents its own valid field alone.          | holds |       |
| presentation-17 | removed \| replaced |                  |         | plain \| loose | control           | never   | cleared  | An element whose mapping ended keeps the projection of its own valid field. | holds |       |
| presentation-18 | unchanged \| added  | leaves           |         |                | plain \| external | never   | authored | An element whose control left returns to the page.                          | holds |       |
| presentation-19 | unchanged \| added  | leaves           |         | bare           | control           | never   | authored | An element whose control left presents its own valid field alone.           | holds |       |
| presentation-20 | unchanged \| added  | leaves           |         | plain \| loose | control           | never   | cleared  | An element whose control left keeps the projection of its own valid field.  | holds |       |

## Second element

| id              | pair                          | control          | field   | authored       | element           | destroy | second   | why                                                                          | state | today |
| --------------- | ----------------------------- | ---------------- | ------- | -------------- | ----------------- | ------- | -------- | ---------------------------------------------------------------------------- | ----- | ----- |
| presentation-21 | unchanged \| added \| removed |                  |         |                | plain \| external | never   | authored | The binding writes nothing on an element no pair names.                      | holds |       |
| presentation-22 | unchanged \| added \| removed |                  |         | bare           | control           | never   | authored | An element no pair names presents its own valid field alone.                 | holds |       |
| presentation-23 | unchanged \| added \| removed |                  |         | plain \| loose | control           | never   | cleared  | An element no pair names holds the projection of its own valid field.        | holds |       |
| presentation-24 | replaced \| swapped           | stays \| renamed | refused |                |                   | never   | refused  | The element that takes the mapping presents `port` alone.                    | holds |       |
| presentation-25 |                               |                  | valid   | bare           |                   | never   | authored | A valid field shows nothing.                                                 | holds |       |
| presentation-26 | replaced \| swapped           | stays \| renamed | valid   | plain \| loose |                   | never   | cleared  | The element that takes the mapping of a valid field withholds the refusal.   | holds |       |
| presentation-27 | replaced \| swapped           | disabled         |         | bare           |                   | never   | authored | A disabled control shows nothing through the element that takes the mapping. | holds |       |
| presentation-28 | replaced \| swapped           | disabled         |         | plain \| loose |                   | never   | cleared  | A disabled control stays mapped, so the authored refusal stays withheld.     | holds |       |
| presentation-29 | replaced \| swapped           | leaves           |         |                | plain \| external | never   | authored | An element whose control left returns to the page.                           | holds |       |
| presentation-30 | replaced \| swapped           | leaves           |         | bare           | control           | never   | authored | An element whose control left presents its own valid field alone.            | holds |       |
| presentation-31 | replaced \| swapped           | leaves           |         | plain \| loose | control           | never   | cleared  | An element whose control left keeps the projection of its own valid field.   | holds |       |

## Summary link

| id              | pair                | control            | field   | destroy | link   | why                                                          | state | today |
| --------------- | ------------------- | ------------------ | ------- | ------- | ------ | ------------------------------------------------------------ | ----- | ----- |
| presentation-32 |                     |                    | valid   | never   | absent | A valid field has no summary link.                           | holds |       |
| presentation-33 |                     | leaves \| disabled | refused | never   | absent | A control that left or is disabled has no reachable target.  | holds |       |
| presentation-34 | unchanged \| added  | stays \| renamed   | refused | never   | first  | The link reaches the mapped element.                         | holds |       |
| presentation-35 | replaced \| swapped | stays \| renamed   | refused | never   | second | The link reaches the element that takes the mapping.         | holds |       |
| presentation-36 | removed             | stays \| renamed   | refused | never   | native | The link reaches the control itself after its mapping ended. | holds |       |
