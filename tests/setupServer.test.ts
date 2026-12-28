import { describe, expect, it } from 'vitest'
import {
	BINDING_TRANSITION_OPTIONS,
	CORE_TRANSITION_OPTIONS,
	FORM_MATRICES_DIRECTORY,
	FORM_MATRIX_SPOKEN,
	PACKAGE_ROOT,
	readFormMatrix,
	readPresentationMatrix,
	TLA_CASES,
	TLA_DIRECTORY,
	WORKSPACE_ROOT,
} from './setupServer.js'

describe('server matrix helpers', () => {
	it('anchors the workspace root and matrix directory and reads the real form matrix', () => {
		const matrix = readFormMatrix()

		expect(WORKSPACE_ROOT.protocol).toBe('file:')
		expect(FORM_MATRICES_DIRECTORY.endsWith('matrices')).toBe(true)
		expect(matrix.scope).toBe('form')
		expect(matrix.rows.length).toBeGreaterThan(0)
		expect(CORE_TRANSITION_OPTIONS.initial).toStrictEqual(['editing'])
		expect(BINDING_TRANSITION_OPTIONS.initial).toStrictEqual(['bound'])
		expect(FORM_MATRIX_SPOKEN.length).toBeGreaterThan(0)
	})

	it('reads the real presentation matrix', () => {
		const matrix = readPresentationMatrix()

		expect(matrix.scope).toBe('presentation')
		expect(matrix.rows.length).toBeGreaterThan(0)
	})

	it('freezes TLA_CASES with one control per invariant', () => {
		expect(Object.isFrozen(TLA_CASES)).toBe(true)
		expect(PACKAGE_ROOT.length).toBeGreaterThan(0)
		expect(TLA_DIRECTORY.endsWith('tla')).toBe(true)
		expect(TLA_CASES.map((entry) => entry.name)).toStrictEqual(['formBindingPress', 'refusal'])
		for (const entry of TLA_CASES) {
			expect(entry.controls.map((control) => control.target)).toStrictEqual([...entry.invariants])
		}
	})
})
