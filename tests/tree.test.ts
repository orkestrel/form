import * as tla from 'tla'
import { FORM_STATUSES } from '@src/core'
import {
	appendMatrixConflict,
	createTeardown,
	dropMatrixRow,
	executeScenarios,
	filterMatrixDistinct,
	filterMatrixRows,
	renderTLAFindings,
	replaceMatrixOutcome,
	replaceMatrixWhy,
	scanMatrix,
	scanMatrixCases,
	scanMatrixIdle,
	scanMatrixSilent,
	scanMatrixSpoken,
	scanMatrixTransitions,
	scanMatrixUnlisted,
} from '@orkestrel/test'
import { listTLASpecs, readTLASpec, scanTLA, scanTLACitations } from '@orkestrel/test/server'
import { describe, expect, it } from 'vitest'
import {
	BINDING_LIFECYCLE_EVENTS,
	BINDING_LIFECYCLE_STATES,
	BROWSER_MATRIX_SUBJECTS,
	buildCoreStateScenarios,
	collectCoreMatrixCases,
	CORE_LIFECYCLE_EVENTS,
	CORE_LIFECYCLE_STATES,
	createCoreScenarioHarness,
	FORM_MATRIX_SURFACES,
	PRESENTATION_AXES,
	PRESENTATION_SUBJECTS,
} from './setup.js'
import {
	BINDING_TRANSITION_OPTIONS,
	CORE_TRANSITION_OPTIONS,
	FORM_MATRIX_SPOKEN,
	PACKAGE_ROOT,
	readFormMatrix,
	readPresentationMatrix,
	TLA_CASES,
	TLA_DIRECTORY,
} from './setupServer.js'

describe('form decision matrix', () => {
	const matrix = readFormMatrix()
	const coreMatrix = filterMatrixRows(matrix, (row) =>
		row.checks.some((check) => check.field === 'surface' && check.value === 'core'),
	)
	const browserMatrix = filterMatrixRows(matrix, (row) =>
		row.checks.some((check) => check.field === 'surface' && check.value === 'browser'),
	)
	const coreCases = collectCoreMatrixCases()
	const allSubjects = [...coreCases.map((entry) => entry.subject), ...BROWSER_MATRIX_SUBJECTS]

	it('passes structural validation and static conflict checks', () => {
		expect(scanMatrix(matrix)).toStrictEqual([])
	})

	it('satisfies core and browser state-transition completeness, determinism, reachability, and sink guards', () => {
		expect(scanMatrixTransitions(coreMatrix, CORE_TRANSITION_OPTIONS)).toStrictEqual([])
		expect(scanMatrixTransitions(browserMatrix, BINDING_TRANSITION_OPTIONS)).toStrictEqual([])
	})

	it('covers every declared surface, status, state, and event in its condition columns', () => {
		expect(scanMatrixUnlisted(matrix, 'surface', FORM_MATRIX_SURFACES)).toStrictEqual([])
		expect(scanMatrixUnlisted(matrix, 'from', FORM_STATUSES)).toStrictEqual([])
		expect(
			scanMatrixUnlisted(matrix, 'from', [...CORE_LIFECYCLE_STATES, ...BINDING_LIFECYCLE_STATES]),
		).toStrictEqual([])
		expect(
			scanMatrixUnlisted(matrix, 'event', [...CORE_LIFECYCLE_EVENTS, ...BINDING_LIFECYCLE_EVENTS]),
		).toStrictEqual([])
	})

	it('executes core StateScenario transitions sequentially against real Form instances', async () => {
		const teardown = createTeardown()
		try {
			await expect(
				executeScenarios(buildCoreStateScenarios(), () => {
					const harness = createCoreScenarioHarness()
					teardown.add(() => harness.destroy())
					return harness
				}),
			).resolves.toBeUndefined()
		} finally {
			await teardown.destroy()
		}
	})

	it('matches every observed real Form case with zero unread or conflicting outcomes', () => {
		const distinct = filterMatrixDistinct(coreCases)
		expect(distinct.length).toBe(coreCases.length)
		expect(scanMatrixCases(matrix, distinct, 'ruled')).toStrictEqual([])
		expect(scanMatrixCases(matrix, distinct, 'today')).toStrictEqual([])
	})

	it('exercises every active rule row across the supplied core and browser subjects', () => {
		expect(scanMatrixIdle(matrix, allSubjects, 'ruled')).toStrictEqual([])
		expect(scanMatrixIdle(matrix, allSubjects, 'today')).toStrictEqual([])
	})

	it('grounds every prose rationale concept in its checked condition columns', () => {
		expect(scanMatrixSpoken(matrix, FORM_MATRIX_SPOKEN)).toStrictEqual([])
	})
})

describe('presentation decision matrix', () => {
	const matrix = readPresentationMatrix()

	it('passes structural validation and static conflict checks', () => {
		expect(scanMatrix(matrix)).toStrictEqual([])
	})

	it.for(Object.entries(PRESENTATION_AXES))(
		'covers every value of the %s axis',
		([axis, values]) => {
			expect(scanMatrixUnlisted(matrix, axis, values)).toStrictEqual([])
		},
	)

	it.for(['first', 'second', 'native', 'link'])('answers %s for every subject', (outcome) => {
		expect(scanMatrixSilent(matrix, PRESENTATION_SUBJECTS, outcome, 'ruled')).toStrictEqual([])
	})

	it('exercises every active rule row across the driven subjects', () => {
		expect(scanMatrixIdle(matrix, PRESENTATION_SUBJECTS, 'ruled')).toStrictEqual([])
		expect(scanMatrixIdle(matrix, PRESENTATION_SUBJECTS, 'today')).toStrictEqual([])
	})

	it('catches a dropped row, a conflicting row, an unlisted value, and an unreached row', () => {
		const dropped = dropMatrixRow(matrix, 'presentation-15')
		const conflicted = appendMatrixConflict(matrix, 'presentation-15', 'first', 'stale')
		const kept = PRESENTATION_SUBJECTS.filter((subject) => subject.pair !== 'removed')

		expect(
			scanMatrixSilent(dropped, PRESENTATION_SUBJECTS, 'first', 'ruled').length,
		).toBeGreaterThan(0)
		expect(scanMatrix(conflicted).some((finding) => finding.rule === 'conflict')).toBe(true)
		expect(
			scanMatrixUnlisted(matrix, 'pair', ['unlisted_pair']).map((finding) => finding.id),
		).toStrictEqual(['unlisted_pair'])
		expect(scanMatrixIdle(matrix, kept, 'ruled').map((finding) => finding.id)).toStrictEqual([
			'presentation-36',
		])
	})
})

describe('planted negative controls', () => {
	const matrix = readFormMatrix()
	const coreMatrix = filterMatrixRows(matrix, (row) =>
		row.checks.some((check) => check.field === 'surface' && check.value === 'core'),
	)
	const coreCases = collectCoreMatrixCases()
	const allSubjects = [...coreCases.map((entry) => entry.subject), ...BROWSER_MATRIX_SUBJECTS]

	it('catches a dropped transition row as a missing state-event cell', () => {
		const dropped = dropMatrixRow(coreMatrix, 'form-4')
		const findings = scanMatrixTransitions(dropped, CORE_TRANSITION_OPTIONS)

		expect(findings.some((finding) => finding.detail.includes('missing transition cell'))).toBe(
			true,
		)
	})

	it('catches an overlapping conflicting outcome row through scanMatrix', () => {
		const conflicted = appendMatrixConflict(matrix, 'form-1', 'outcome', 'refused', 'form-9999')
		const findings = scanMatrix(conflicted)

		expect(findings.some((finding) => finding.rule === 'conflict')).toBe(true)
	})

	it('catches a non-terminal sink and an unreachable state through scanMatrixTransitions', () => {
		const sinkMatrix = ['form-15', 'form-17', 'form-19', 'form-20'].reduce(
			(acc, id) => replaceMatrixOutcome(acc, id, 'to', 'pending'),
			coreMatrix,
		)
		const unreachableMatrix = replaceMatrixOutcome(coreMatrix, 'form-4', 'to', 'editing')
		const sinkFindings = scanMatrixTransitions(sinkMatrix, CORE_TRANSITION_OPTIONS)
		const unreachableFindings = scanMatrixTransitions(unreachableMatrix, CORE_TRANSITION_OPTIONS)

		expect(sinkFindings.some((finding) => finding.detail.includes('no outgoing exit'))).toBe(true)
		expect(
			unreachableFindings.some((finding) => finding.detail.includes('unreachable from initial')),
		).toBe(true)
	})

	it('catches an unlisted catalog event through scanMatrixUnlisted', () => {
		const findings = scanMatrixUnlisted(matrix, 'event', [
			...CORE_LIFECYCLE_EVENTS,
			'unlisted_event',
		])

		expect(findings.map((finding) => finding.id)).toStrictEqual(['unlisted_event'])
	})

	it('catches an unreached rule row through scanMatrixIdle when its subjects are omitted', () => {
		const reduced = allSubjects.filter(
			(subject) =>
				!(
					subject.surface === 'core' &&
					subject.from === 'editing' &&
					subject.event === 'prepare' &&
					subject.valid === 'yes'
				),
		)
		const findings = scanMatrixIdle(matrix, reduced, 'ruled')

		expect(findings.some((finding) => finding.id === 'form-4')).toBe(true)
	})

	it('catches an observed outcome mismatch through scanMatrixCases', () => {
		const [sample] = coreCases
		if (sample === undefined) throw new Error('Expected core cases')
		const wrong = {
			...sample,
			observed: { to: 'abandoned', outcome: 'settled' },
		}

		expect(scanMatrixCases(matrix, [wrong], 'today').length).toBeGreaterThan(0)
	})

	it('catches ungrounded prose concepts through scanMatrixSpoken', () => {
		const faulted = replaceMatrixWhy(matrix, 'form-1', 'Checks receipt without guarding receipt.')
		const findings = scanMatrixSpoken(faulted, FORM_MATRIX_SPOKEN)

		expect(findings.some((finding) => finding.id === 'form-1')).toBe(true)
	})
})

describe('TLA-ts concurrency models', () => {
	it('lists every tracked TLA-ts specification 1:1 with TLA_CASES', () => {
		const names = TLA_CASES.map((entry) => entry.name)
		expect(listTLASpecs(TLA_DIRECTORY)).toStrictEqual(
			names.toSorted((left, right) => left.localeCompare(right, 'en')),
		)
	})

	it.for(TLA_CASES)(
		'verifies $name TLA-ts model and negative controls',
		{ timeout: 60_000 },
		async (entry) => {
			const source = readTLASpec(TLA_DIRECTORY, entry.name)
			expect(renderTLAFindings(scanTLACitations(PACKAGE_ROOT, entry, source))).toBe('')
			const result = await scanTLA(tla, entry, source)
			expect(renderTLAFindings(result.findings)).toBe('')
			expect(result.distinct).toBeGreaterThan(0)
		},
	)
})
