import type { Matrix, MatrixTransitionOptions, MatrixValue } from '@orkestrel/test'
import { resolveRoot } from '@orkestrel/test'
import { readMatrix } from '@orkestrel/test/server'
import { fileURLToPath } from 'node:url'
import type { FormMatrixSurface } from './setup.js'
import {
	BINDING_LIFECYCLE_EVENTS,
	BINDING_LIFECYCLE_GUARDS,
	BINDING_LIFECYCLE_STATES,
	CORE_LIFECYCLE_EVENTS,
	CORE_LIFECYCLE_GUARDS,
	CORE_LIFECYCLE_STATES,
} from './setup.js'

/** Holds the workspace root URL anchored from `tests/setupServer.ts`. */
export const WORKSPACE_ROOT: URL = resolveRoot(import.meta)

/** Holds the path to the Markdown decision matrices directory. */
export const FORM_MATRICES_DIRECTORY: string = fileURLToPath(
	new URL('tests/fixtures/matrices', WORKSPACE_ROOT),
)

/** Configures `scanMatrixTransitions` for the `Form` core lifecycle rows. */
export const CORE_TRANSITION_OPTIONS: MatrixTransitionOptions = Object.freeze({
	states: CORE_LIFECYCLE_STATES,
	events: CORE_LIFECYCLE_EVENTS,
	initial: Object.freeze(['editing']),
	terminal: Object.freeze(['settled', 'abandoned']),
	guards: CORE_LIFECYCLE_GUARDS,
	time: 'ruled',
})

/** Configures `scanMatrixTransitions` for the `FormBinding` browser synchronization rows. */
export const BINDING_TRANSITION_OPTIONS: MatrixTransitionOptions = Object.freeze({
	states: BINDING_LIFECYCLE_STATES,
	events: BINDING_LIFECYCLE_EVENTS,
	initial: Object.freeze(['bound']),
	terminal: Object.freeze(['destroyed']),
	guards: BINDING_LIFECYCLE_GUARDS,
	time: 'ruled',
})

/** Pairs domain concepts invoked in `why` prose with the condition columns that ground them. */
export const FORM_MATRIX_SPOKEN: ReadonlyArray<readonly [RegExp, readonly string[]]> =
	Object.freeze([
		[/\breceipt\b/iu, ['receipt']],
		[/\bvalid(?:ity|ation)?\b|\binvalid\b/iu, ['valid']],
		[/\bdefer(?:red|ral)?\b/iu, ['defer', 'from']],
		[/\bterminal\b/iu, ['from']],
	])

/**
 * Reads and parses the `form` Markdown decision matrix.
 *
 * @returns The parsed `form` matrix.
 */
export function readFormMatrix(): Matrix {
	return readMatrix(FORM_MATRICES_DIRECTORY, 'form')
}

/**
 * Filters `matrix` to the rows scoped to one `surface` (`core` or `browser`).
 *
 * @param matrix - The source matrix.
 * @param surface - The target surface name.
 * @returns A matrix copy carrying only rows belonging to `surface`.
 */
export function filterFormMatrixSurface(matrix: Matrix, surface: FormMatrixSurface): Matrix {
	return {
		...matrix,
		rows: matrix.rows.filter((row) =>
			row.checks.some((check) => check.field === 'surface' && check.value === surface),
		),
	}
}

/**
 * Returns a copy of `matrix` with one row removed, as a negative control for missing rules.
 *
 * @param matrix - The source matrix.
 * @param id - The row identifier to omit.
 * @returns A matrix copy lacking `id`.
 */
export function dropFormMatrixRow(matrix: Matrix, id: string): Matrix {
	return {
		...matrix,
		rows: matrix.rows.filter((row) => row.id !== id),
	}
}

/**
 * Returns a copy of `matrix` with a duplicate row concluding a conflicting outcome value.
 *
 * @param matrix - The source matrix.
 * @param id - The row identifier to duplicate with a conflicting outcome.
 * @param key - The outcome column name to alter.
 * @param value - The conflicting scalar outcome value.
 * @returns A matrix copy carrying the conflicting duplicate row.
 */
export function conflictFormMatrixRow(
	matrix: Matrix,
	id: string,
	key: string,
	value: MatrixValue,
): Matrix {
	const target = matrix.rows.find((row) => row.id === id)
	if (target === undefined) throw new Error(`Missing matrix row: ${id}`)
	return {
		...matrix,
		rows: [
			...matrix.rows,
			{
				...target,
				id: `${matrix.scope}-9999`,
				outcomes: target.outcomes.map((outcome) =>
					outcome.key === key ? { key, value } : outcome,
				),
			},
		],
	}
}

/**
 * Returns a copy of `matrix` whose `pending` state loops on itself, forming a non-terminal sink.
 *
 * @param matrix - The source matrix.
 * @returns A matrix copy with a non-terminal sink at `pending`.
 */
export function createSinkFormMatrix(matrix: Matrix): Matrix {
	return {
		...matrix,
		rows: matrix.rows.map((row) =>
			row.checks.some((check) => check.field === 'from' && check.value === 'pending')
				? {
						...row,
						outcomes: row.outcomes.map((outcome) =>
							outcome.key === 'to' ? { key: 'to', value: 'pending' } : outcome,
						),
					}
				: row,
		),
	}
}

/**
 * Returns a copy of `matrix` where transitions into `pending` redirect to `editing`, leaving `pending` unreachable.
 *
 * @param matrix - The source matrix.
 * @returns A matrix copy where `pending` cannot be reached from `initial`.
 */
export function createUnreachableFormMatrix(matrix: Matrix): Matrix {
	return {
		...matrix,
		rows: matrix.rows.map((row) =>
			row.outcomes.some((outcome) => outcome.key === 'to' && outcome.value === 'pending')
				? {
						...row,
						outcomes: row.outcomes.map((outcome) =>
							outcome.key === 'to' && outcome.value === 'pending'
								? { key: 'to', value: 'editing' }
								: outcome,
						),
					}
				: row,
		),
	}
}

/**
 * Returns a copy of `matrix` whose `form-1` rationale speaks of `receipt` without checking it.
 *
 * @param matrix - The source matrix.
 * @returns A matrix copy with an ungrounded `why` rationale on `form-1`.
 */
export function createSpokenFaultFormMatrix(matrix: Matrix): Matrix {
	return {
		...matrix,
		rows: matrix.rows.map((row) =>
			row.id === 'form-1' ? { ...row, why: 'Checks receipt without guarding receipt.' } : row,
		),
	}
}
