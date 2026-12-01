import { parseMatrix, scanMatrix, scanMatrixSpoken, scanMatrixTransitions } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import {
	BINDING_TRANSITION_OPTIONS,
	conflictFormMatrixRow,
	CORE_TRANSITION_OPTIONS,
	createSinkFormMatrix,
	createSpokenFaultFormMatrix,
	createUnreachableFormMatrix,
	dropFormMatrixRow,
	filterFormMatrixSurface,
	FORM_MATRICES_DIRECTORY,
	FORM_MATRIX_SPOKEN,
	readFormMatrix,
	WORKSPACE_ROOT,
} from './setupServer.js'

const SYNTHETIC_MATRIX = parseMatrix(
	'sample',
	[
		'# Sample',
		'',
		'Whether a sample transition holds.',
		'',
		'## Reading',
		'',
		'- A row matches when every condition cell holds.',
		'',
		'## Axes',
		'',
		'| column  | part      | from         |',
		'| ------- | --------- | ------------ |',
		'| surface | condition | core         |',
		'| from    | condition | state        |',
		'| event   | condition | door         |',
		'| receipt | condition | none/current |',
		'| to      | outcome   | next state   |',
		'| outcome | outcome   | result       |',
		'',
		'## Rules',
		'',
		'| id       | surface | from    | event | receipt | to      | outcome | why            | state | today |',
		'| -------- | ------- | ------- | ----- | ------- | ------- | ------- | -------------- | ----- | ----- |',
		'| sample-1 | core    | editing | go    |         | pending | moved   | Moves forward. | holds |       |',
		'| sample-2 | core    | pending | back  | current | editing | back    | Receipt back.  | holds |       |',
	].join('\n'),
)

describe('server matrix helpers', () => {
	it('anchors the workspace root and matrix directory and reads the real form matrix', () => {
		const matrix = readFormMatrix()

		expect(WORKSPACE_ROOT.protocol).toBe('file:')
		expect(FORM_MATRICES_DIRECTORY.endsWith('matrices')).toBe(true)
		expect(matrix.scope).toBe('form')
		expect(matrix.rows.length).toBeGreaterThan(0)
		expect(CORE_TRANSITION_OPTIONS.initial).toStrictEqual(['editing'])
		expect(BINDING_TRANSITION_OPTIONS.initial).toStrictEqual(['bound'])
	})

	it('drops a named row or filters by surface without mutating the source', () => {
		const dropped = dropFormMatrixRow(SYNTHETIC_MATRIX, 'sample-1')
		const coreOnly = filterFormMatrixSurface(readFormMatrix(), 'core')

		expect(SYNTHETIC_MATRIX.rows).toHaveLength(2)
		expect(dropped.rows.map((row) => row.id)).toStrictEqual(['sample-2'])
		expect(coreOnly.rows.length).toBeGreaterThan(0)
		expect(
			coreOnly.rows.every((row) =>
				row.checks.some((check) => check.field === 'surface' && check.value === 'core'),
			),
		).toBe(true)
	})

	it('introduces a conflicting duplicate row caught by scanMatrix', () => {
		const conflicted = conflictFormMatrixRow(SYNTHETIC_MATRIX, 'sample-1', 'outcome', 'clashed')

		expect(scanMatrix(conflicted).some((finding) => finding.rule === 'conflict')).toBe(true)
		expect(() => conflictFormMatrixRow(SYNTHETIC_MATRIX, 'missing', 'outcome', 'x')).toThrow(
			'Missing matrix row: missing',
		)
	})

	it('creates a non-terminal sink at pending and an unreachable pending mutation', () => {
		const miniOptions = {
			states: ['editing', 'pending'],
			events: ['go', 'back'],
			initial: ['editing'],
			guards: [{ surface: 'core', receipt: 'current' }],
		}
		const sink = createSinkFormMatrix(SYNTHETIC_MATRIX)
		const unreachable = createUnreachableFormMatrix(SYNTHETIC_MATRIX)

		expect(
			scanMatrixTransitions(sink, miniOptions).some((finding) =>
				finding.detail.includes('no outgoing exit'),
			),
		).toBe(true)
		expect(
			scanMatrixTransitions(unreachable, miniOptions).some((finding) =>
				finding.detail.includes('unreachable from initial'),
			),
		).toBe(true)
	})

	it('introduces an ungrounded spoken concept caught by scanMatrixSpoken', () => {
		const formMatrix = readFormMatrix()
		const faulted = createSpokenFaultFormMatrix(formMatrix)

		expect(
			scanMatrixSpoken(faulted, FORM_MATRIX_SPOKEN).some((finding) => finding.id === 'form-1'),
		).toBe(true)
	})
})
