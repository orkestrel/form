import type { Matrix, MatrixTransitionOptions, TLACase } from '@orkestrel/test'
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

/** Holds the package root directory path anchored from `tests/setupServer.ts`. */
export const PACKAGE_ROOT: string = fileURLToPath(WORKSPACE_ROOT)

/** Holds the path to the TLA-ts fixtures directory. */
export const TLA_DIRECTORY: string = fileURLToPath(new URL('tests/fixtures/tla', WORKSPACE_ROOT))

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
 * Reads and parses the `presentation` Markdown decision matrix.
 *
 * @returns The parsed `presentation` matrix.
 */
export function readPresentationMatrix(): Matrix {
	return readMatrix(FORM_MATRICES_DIRECTORY, 'presentation')
}

/** Declares the bounded TLA-ts concurrency models verified by `tests/tree.test.ts`. */
export const TLA_CASES: readonly TLACase[] = Object.freeze([
	{
		name: 'formBindingPress',
		subjects: ['src/browser/FormBinding.ts'],
		deadlock: false,
		invariants: [
			'noTouchAfterDestroy',
			'noTimerLeakAfterDestroy',
			'noMicrotaskDrainAfterDestroy',
			'deferredClearedAtDestroy',
		],
		states: 96,
		controls: [
			{
				target: 'noTouchAfterDestroy',
				from: '\tstate.flushingTouch = false\n\tif (state.destroyed) return\n\tstate.lastTouch',
				to: '\tstate.flushingTouch = false\n\tstate.lastTouch',
			},
			{
				target: 'noTimerLeakAfterDestroy',
				from: '\tstate.destroyed = true\n\tstate.releaseTimer = false',
				to: '\tstate.destroyed = true',
			},
			{
				target: 'noMicrotaskDrainAfterDestroy',
				from: '\tstate.microtaskQueued = false\n\tif (state.destroyed) return\n\tstate.lastDrain',
				to: '\tstate.microtaskQueued = false\n\tstate.lastDrain',
			},
			{
				target: 'deferredClearedAtDestroy',
				from: '\tstate.pointerHeld = false\n\tstate.deferredTouch = false',
				to: '\tstate.pointerHeld = false',
			},
		],
	},
	{
		name: 'refusal',
		subjects: ['src/browser/FormBinding.ts'],
		deadlock: false,
		invariants: [
			'neverTakesMovedFocus',
			'noFocusAfterDestroy',
			'noFocusDuringLaterPreparation',
			'noFocusWithoutRulelessError',
			'noFocusAfterClear',
		],
		states: 410,
		controls: [
			{
				target: 'neverTakesMovedFocus',
				from: "\tstate.refusalQueued = false\n\tif (state.focus === 'moved') return\n",
				to: '\tstate.refusalQueued = false\n',
			},
			{
				target: 'noFocusAfterDestroy',
				from: "\tstate.destroyed = true\n\tstate.receipt = 'none'\n\tstate.refusalQueued = false",
				to: "\tstate.destroyed = true\n\tstate.receipt = 'none'",
			},
			{
				target: 'noFocusDuringLaterPreparation',
				from: "\tstate.receipt = 'external'\n\tstate.refusalQueued = false",
				to: "\tstate.receipt = 'external'",
			},
			{
				target: 'noFocusWithoutRulelessError',
				from: "\tif (state.error !== 'ruleless') return\n\tstate.focusAtMove = state.focus",
				to: '\tstate.focusAtMove = state.focus',
			},
			{
				target: 'noFocusAfterClear',
				from: '\tstate.cleared = true\n\tstate.refusalQueued = false',
				to: '\tstate.cleared = true',
			},
		],
	},
])
