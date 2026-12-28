# Refusal

Where `FormBinding` leaves focus and whether it calls `reveal` when a pending submission ends.

## Reading

- Every rule row matches when every non-blank condition cell evaluates to `met`.
- The scene holds one form with a reachable field, a hidden field `reveal` shows, a hidden field `reveal` leaves hidden, a companion field, a submit button, and an external button outside the form.
- `target` reads `refused` when focus moved to the refused field and `kept` when focus stayed where it stood before the ending.
- `revealed` reads `yes` when the `reveal` hook ran and `no` when it did not run.
- Every row holds today against the real implementation, so `today` stays blank.

## Axes

| column   | part      | from                                                                                   |
| -------- | --------- | -------------------------------------------------------------------------------------- |
| ending   | condition | REFUSAL_AXES: how the pending receipt ends, or `direct` when prepared outside submit   |
| focus    | condition | REFUSAL_AXES: where focus stands when the refusal microtask checks it                  |
| answer   | condition | REFUSAL_AXES: the ruleless refusal present at that check (`absent` when there is none) |
| target   | outcome   | Whether focus moved to the `refused` field or `kept` its place                         |
| revealed | outcome   | Whether the `reveal` hook ran (`yes` or `no`)                                          |

## Aborted binding submissions

| id         | ending | focus    | answer      | target  | revealed | why                                                                                | state | today |
| ---------- | ------ | -------- | ----------- | ------- | -------- | ---------------------------------------------------------------------------------- | ----- | ----- |
| refusal-1  | abort  | held     | reachable   | refused | no       | Focus stands on the held element and a refused field is in reach, so focus moves.  | holds |       |
| refusal-2  | abort  | held     | reveal      | refused | yes      | Focus stands on the held element and `reveal` brings the refused field into reach. | holds |       |
| refusal-3  | abort  | held     | unreachable | kept    | yes      | `reveal` runs for the unreachable refused field and leaves focus where it stood.   | holds |       |
| refusal-4  | abort  | held     | absent      | kept    | no       | No error without a rule exists, so focus stays on the held element.                | holds |       |
| refusal-5  | abort  | body     | reachable   | refused | no       | Focus stands on `body` and a refused field is in reach, so focus moves.            | holds |       |
| refusal-6  | abort  | body     | reveal      | refused | yes      | Focus stands on `body` and `reveal` brings the refused field into reach.           | holds |       |
| refusal-7  | abort  | body     | unreachable | kept    | yes      | `reveal` runs from `body` for the unreachable refused field and moves nothing.     | holds |       |
| refusal-8  | abort  | body     | absent      | kept    | no       | No error without a rule exists, so focus stays on `body`.                          | holds |       |
| refusal-9  | abort  | field    | reachable   | kept    | no       | Focus moved to another field, so the binding never takes it.                       | holds |       |
| refusal-10 | abort  | field    | reveal      | kept    | no       | Focus moved to another field, so `reveal` does not run and focus stays.            | holds |       |
| refusal-11 | abort  | field    | unreachable | kept    | no       | Focus moved to another field, so `reveal` does not run and focus stays.            | holds |       |
| refusal-12 | abort  | field    | absent      | kept    | no       | Focus moved to another field and no ruleless error exists, so nothing moves.       | holds |       |
| refusal-13 | abort  | external | reachable   | kept    | no       | Focus moved outside the form, so the binding never takes it.                       | holds |       |
| refusal-14 | abort  | external | reveal      | kept    | no       | Focus moved outside the form, so `reveal` does not run and focus stays.            | holds |       |
| refusal-15 | abort  | external | unreachable | kept    | no       | Focus moved outside the form, so `reveal` does not run and focus stays.            | holds |       |
| refusal-16 | abort  | external | absent      | kept    | no       | Focus moved outside the form and no ruleless error exists, so nothing moves.       | holds |       |

## Endings that move nothing

| id         | ending  | target | revealed | why                                                                                    | state | today |
| ---------- | ------- | ------ | -------- | -------------------------------------------------------------------------------------- | ----- | ----- |
| refusal-17 | accept  | kept   | no       | Accepting a receipt ends the submission without moving focus.                          | holds |       |
| refusal-18 | clear   | kept   | no       | Clearing the document cancels any refusal focus queued for its aborted receipt.        | holds |       |
| refusal-19 | abandon | kept   | no       | Abandoning the document destroys the binding and cancels any queued refusal focus.     | holds |       |
| refusal-20 | destroy | kept   | no       | Destroying the binding cancels any queued refusal focus before the microtask runs.     | holds |       |
| refusal-21 | prepare | kept   | no       | A later preparation cancels any queued refusal focus from the earlier aborted receipt. | holds |       |
| refusal-22 | direct  | kept   | no       | An abort of a receipt prepared outside the binding moves nothing.                      | holds |       |
