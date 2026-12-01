import type { Matrix, MatrixTransitionOptions } from '@orkestrel/test'
import { resolveRoot } from '@orkestrel/test'
import { readMatrix } from '@orkestrel/test/server'
import { fileURLToPath } from 'node:url'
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
