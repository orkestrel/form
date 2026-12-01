import { describe, expect, it } from 'vitest'
import {
	BINDING_TRANSITION_OPTIONS,
	CORE_TRANSITION_OPTIONS,
	FORM_MATRICES_DIRECTORY,
	FORM_MATRIX_SPOKEN,
	readFormMatrix,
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
})
