import type { FieldRule, FormField } from '@src/core'
import type { MatrixCase } from '@orkestrel/test'
import { createFormBinding, readForm } from '@src/browser'
import { createForm } from '@src/core'
import {
	appendMatrixConflict,
	createRecorder,
	createTeardown,
	dropMatrixRow,
	executeScenarios,
	filterMatrixDistinct,
	parseMatrix,
	requireValue,
	scanMatrix,
	scanMatrixCases,
	scanMatrixIdle,
	scanMatrixSilent,
	scanMatrixUnlisted,
} from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import formMatrixMarkdown from '../../fixtures/matrices/form.md?raw'
import presentationMatrixMarkdown from '../../fixtures/matrices/presentation.md?raw'
import projectionMatrixMarkdown from '../../fixtures/matrices/projection.md?raw'
import refusalMatrixMarkdown from '../../fixtures/matrices/refusal.md?raw'
import sentenceMatrixMarkdown from '../../fixtures/matrices/sentence.md?raw'
import {
	BROWSER_MATRIX_SUBJECTS,
	PRESENTATION_SUBJECTS,
	PROJECTION_AXES,
	PROJECTION_SUBJECTS,
	REFUSAL_AXES,
	REFUSAL_SUBJECTS,
	SENTENCE_AXES,
	SENTENCE_SUBJECTS,
	validateViewName,
} from '../../setup.js'
import {
	buildBrowserStateScenarios,
	collectBrowserMatrixCases,
	collectEditCases,
	collectProjectionCases,
	createBrowserScenarioHarness,
	createMarkupForm,
	drivePresentationCase,
	EDIT_AXES,
	EDIT_SUBJECTS,
	readNativeInput,
} from '../../setupBrowser.js'

describe('browser integration', () => {
	it('executes the native guide example with the documented values', () => {
		const element = document.createElement('form')
		element.innerHTML = '<input name="name"><button>Save</button>'
		document.body.append(element)
		const model = createForm({ fields: [{ name: 'name', control: 'text', default: 'Ada' }] })
		const binding = createFormBinding(element, model)
		try {
			const input = requireValue(element.querySelector('input'))
			expect(input.value).toBe('Ada')
			input.value = 'Grace'
			binding.read()
			element.requestSubmit()
			const receipt = requireValue(model.pending)
			expect(receipt.values.name).toBe('Grace')
			model.fill('name', 'Later edit')
			expect(model.accept(receipt)).toBe(true)
			expect(model.dirty).toBe(true)
			element.reset()
			expect(input.value).toBe('Grace')
			expect(model.dirty).toBe(false)
			binding.refresh()
			binding.destroy()
			expect(model.status).toBe('editing')
		} finally {
			binding.destroy()
			model.destroy()
			element.remove()
		}
	})

	it('edits, submits a native receipt, acknowledges its snapshot and restores that baseline', async () => {
		const element = document.createElement('form')
		element.innerHTML =
			'<label>Name<input name="name"></label><button>Save</button><button type="reset">Discard changes</button>'
		document.body.append(element)
		const model = createForm({
			fields: [{ name: 'name', control: 'text', default: 'Ada', rule: { required: true } }],
		})
		const binding = createFormBinding(element, model)
		try {
			const input = requireValue(element.querySelector('input'))
			await userEvent.fill(input, 'Grace')
			await userEvent.click(requireValue(element.querySelector('button')))
			const receipt = requireValue(model.pending)
			expect(receipt.values.name).toBe('Grace')
			await userEvent.fill(input, 'Later edit')
			expect(model.accept(receipt)).toBe(true)
			expect(model.dirty).toBe(true)
			await userEvent.click(requireValue(element.querySelector('button[type="reset"]')))
			expect(input.value).toBe('Grace')
			expect(model.dirty).toBe(false)
		} finally {
			binding.destroy()
			model.destroy()
			element.remove()
		}
	})

	it('executes browser StateScenario transitions sequentially against real FormBinding instances', async () => {
		const teardown = createTeardown()
		try {
			await expect(
				executeScenarios(buildBrowserStateScenarios(), () => {
					const harness = createBrowserScenarioHarness({ defer: true })
					teardown.add(() => harness.destroy())
					return harness
				}),
			).resolves.toBeUndefined()
		} finally {
			await teardown.destroy()
		}
	})

	it('matches every observed real FormBinding synchronization case against the form matrix', async () => {
		const matrix = parseMatrix('form', formMatrixMarkdown)
		const cases = await collectBrowserMatrixCases(BROWSER_MATRIX_SUBJECTS)
		const distinct = filterMatrixDistinct(cases)

		expect(distinct.length).toBe(cases.length)
		expect(scanMatrixCases(matrix, distinct, 'ruled')).toStrictEqual([])
		expect(scanMatrixCases(matrix, distinct, 'today')).toStrictEqual([])
	})

	it('matches every observed presentation change against the presentation matrix', () => {
		const matrix = parseMatrix('presentation', presentationMatrixMarkdown)
		const cases = PRESENTATION_SUBJECTS.map((subject) => drivePresentationCase(subject))

		expect(scanMatrixCases(matrix, cases, 'ruled')).toStrictEqual([])
		expect(scanMatrixCases(matrix, cases, 'today')).toStrictEqual([])
	})

	it('reads a native form, overlays a page rule, and binds native and document checks together', async () => {
		const fixture = createMarkupForm(
			'<form><label>View name<input name="view" required minlength="3"></label><label>Email<input type="email" name="email" value="ada@example.test" required></label><button type="submit">Save</button></form>',
		)
		try {
			const { schema, values } = readForm(fixture.element)
			const model = createForm(
				{
					...schema,
					fields: schema.fields.map((field) =>
						field.name === 'view'
							? {
									...field,
									rule: {
										...field.rule,
										custom: validateViewName,
									},
								}
							: field,
					),
				},
				{ values },
			)
			const binding = createFormBinding(fixture.element, model)
			try {
				const view = readNativeInput(fixture.host, 'view')
				await userEvent.fill(view, 'All')
				fixture.element.requestSubmit()
				expect(model.pending).toBeUndefined()
				expect(model.errors).toStrictEqual([{ field: 'view', message: 'That name is taken.' }])

				await userEvent.fill(view, 'ab')
				fixture.element.requestSubmit()
				expect(model.pending).toBeUndefined()

				await userEvent.fill(view, 'Inbox')
				fixture.element.requestSubmit()
				const receipt = requireValue(model.pending)
				expect(receipt.values).toStrictEqual({ view: 'Inbox', email: 'ada@example.test' })
				expect(model.accept(receipt)).toBe(true)
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})

	it('keeps revealed passwords, empty dynamic selects, and disabled radio groups sound across changes', () => {
		const fixture = createMarkupForm(
			'<form><input type="text" name="secret" autocomplete="current-password" value="open" required><select name="country" required></select><select multiple name="tags" required></select><fieldset disabled><legend>Plan</legend><label><input type="radio" name="plan" value="a" required>A</label><label><input type="radio" name="plan" value="b">B</label></fieldset></form>',
		)
		try {
			const projection = readForm(fixture.element)
			const errors = createRecorder<readonly [unknown]>()
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model, { on: { error: errors.handler } })
			try {
				const secret = readNativeInput(fixture.host, 'secret')
				const country = requireValue(fixture.element.querySelector('select[name="country"]'))
				const tags = requireValue(fixture.element.querySelector('select[name="tags"]'))
				const fieldset = requireValue(fixture.element.querySelector('fieldset'))

				secret.type = 'password'
				binding.refresh()
				expect(errors.count).toBe(0)
				expect(model.values.secret).toBe('open')

				const lv = document.createElement('option')
				lv.value = 'lv'
				lv.text = 'Latvia'
				lv.selected = true
				country.append(lv)
				country.dispatchEvent(new Event('change', { bubbles: true }))

				const token = document.createElement('option')
				token.value = 'urgent'
				token.text = 'urgent'
				token.selected = true
				tags.append(token)
				tags.dispatchEvent(new Event('change', { bubbles: true }))

				expect(model.disabled.has('plan')).toBe(true)
				expect(model.valid).toBe(true)

				fieldset.disabled = false
				binding.refresh()
				expect(model.disabled.has('plan')).toBe(false)
				expect(model.valid).toBe(false)
				expect(errors.count).toBe(0)
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})
})

describe('projection decision matrix', () => {
	const matrix = parseMatrix('projection', projectionMatrixMarkdown)

	it('passes structural validation, axis coverage, silence, idle checks, and real browser parity', async () => {
		expect(scanMatrix(matrix)).toStrictEqual([])
		for (const [axis, values] of Object.entries(PROJECTION_AXES)) {
			expect(scanMatrixUnlisted(matrix, axis, values)).toStrictEqual([])
		}
		for (const outcome of ['result', 'field', 'required', 'answer', 'bound']) {
			expect(scanMatrixSilent(matrix, PROJECTION_SUBJECTS, outcome, 'ruled')).toStrictEqual([])
		}
		const subjects = [...PROJECTION_SUBJECTS, ...EDIT_SUBJECTS]
		expect(scanMatrixIdle(matrix, subjects, 'ruled')).toStrictEqual([])
		expect(scanMatrixIdle(matrix, subjects, 'today')).toStrictEqual([])

		const cases = await collectProjectionCases(PROJECTION_SUBJECTS)
		const distinct = filterMatrixDistinct(cases)
		expect(distinct.length).toBe(cases.length)
		expect(scanMatrixCases(matrix, distinct, 'ruled')).toStrictEqual([])
		expect(scanMatrixCases(matrix, distinct, 'today')).toStrictEqual([])
	})

	it(
		'matches every edit that a page change overtakes against its unread edit row',
		{ timeout: 60_000 },
		async () => {
			for (const [axis, values] of Object.entries(EDIT_AXES)) {
				expect(scanMatrixUnlisted(matrix, axis, values)).toStrictEqual([])
			}
			expect(scanMatrixSilent(matrix, EDIT_SUBJECTS, 'stands', 'ruled')).toStrictEqual([])

			const cases = await collectEditCases(EDIT_SUBJECTS)
			const distinct = filterMatrixDistinct(cases)
			expect(distinct.length).toBe(cases.length)
			expect(scanMatrixCases(matrix, distinct, 'ruled')).toStrictEqual([])
			expect(scanMatrixCases(matrix, distinct, 'today')).toStrictEqual([])
		},
	)

	it('catches a dropped row, a conflicting row, an unlisted axis value, and an unreached row', () => {
		const dropped = dropMatrixRow(matrix, 'projection-11')
		const conflicted = appendMatrixConflict(matrix, 'projection-11', 'field', 'editor')
		const withoutMonth = [...PROJECTION_SUBJECTS, ...EDIT_SUBJECTS].filter(
			(subject) => subject.control !== 'month',
		)

		expect(scanMatrixSilent(dropped, PROJECTION_SUBJECTS, 'field', 'ruled').length).toBeGreaterThan(
			0,
		)
		expect(scanMatrix(conflicted).some((finding) => finding.rule === 'conflict')).toBe(true)
		expect(
			scanMatrixUnlisted(matrix, 'control', ['unlisted_control']).map((finding) => finding.id),
		).toStrictEqual(['unlisted_control'])
		expect(
			scanMatrixIdle(matrix, withoutMonth, 'ruled').map((finding) => finding.id),
		).toStrictEqual(['projection-1'])
	})
})

describe('refusal decision matrix', () => {
	const matrix = parseMatrix('refusal', refusalMatrixMarkdown)

	it('passes structural validation, axis coverage, silence, idle checks, and real browser parity', async () => {
		expect(scanMatrix(matrix)).toStrictEqual([])
		for (const [axis, values] of Object.entries(REFUSAL_AXES)) {
			expect(scanMatrixUnlisted(matrix, axis, values)).toStrictEqual([])
		}
		for (const outcome of ['target', 'revealed']) {
			expect(scanMatrixSilent(matrix, REFUSAL_SUBJECTS, outcome, 'ruled')).toStrictEqual([])
		}
		expect(scanMatrixIdle(matrix, REFUSAL_SUBJECTS, 'ruled')).toStrictEqual([])
		expect(scanMatrixIdle(matrix, REFUSAL_SUBJECTS, 'today')).toStrictEqual([])

		const cases: MatrixCase[] = []
		for (const subject of REFUSAL_SUBJECTS) {
			const fixture = createMarkupForm(
				'<form><input name="reachable"><div hidden data-reveal><input name="behind"></div><div hidden data-unreachable><input name="unreachable"></div><input name="other"><button type="submit">Save</button></form><button type="button" data-outside>Outside</button>',
			)
			const model = createForm(
				{
					fields: [
						{ control: 'text', name: 'reachable', rule: { required: true } },
						{ control: 'text', name: 'behind' },
						{ control: 'text', name: 'unreachable' },
						{ control: 'text', name: 'other' },
					],
				},
				{ values: { reachable: 'Ada', behind: 'Grace', unreachable: 'Linus', other: 'Note' } },
			)
			const reveals = createRecorder<readonly [string]>()
			const revealPane = requireValue(fixture.element.querySelector<HTMLElement>('[data-reveal]'))
			const binding = createFormBinding(fixture.element, model, {
				reveal: (name) => {
					reveals.handler(name)
					if (name === 'behind') revealPane.hidden = false
				},
			})
			try {
				const save = requireValue(
					fixture.element.querySelector<HTMLButtonElement>('button[type="submit"]'),
				)
				const reachable = readNativeInput(fixture.host, 'reachable')
				const behind = readNativeInput(fixture.host, 'behind')
				const other = readNativeInput(fixture.host, 'other')
				const outside = requireValue(
					fixture.host.querySelector<HTMLButtonElement>('[data-outside]'),
				)
				save.focus()
				new Map<string, () => void>([
					['abort', () => fixture.element.requestSubmit(save)],
					['accept', () => fixture.element.requestSubmit(save)],
					['clear', () => fixture.element.requestSubmit(save)],
					['abandon', () => fixture.element.requestSubmit(save)],
					['destroy', () => fixture.element.requestSubmit(save)],
					['prepare', () => fixture.element.requestSubmit(save)],
					[
						'direct',
						() => {
							model.prepare()
						},
					],
				]).get(String(subject.ending))?.()
				const receipt = requireValue(model.pending)
				new Map<string, () => void>([
					['held', () => undefined],
					['body', () => save.blur()],
					['field', () => other.focus()],
					['external', () => outside.focus()],
				]).get(String(subject.focus))?.()
				const before = document.activeElement
				new Map<string, () => void>([
					[
						'abort',
						() => {
							new Map<string, () => void>([
								[
									'reachable',
									() => {
										model.invalidate('reachable', 'Refused', receipt)
									},
								],
								[
									'reveal',
									() => {
										model.invalidate('behind', 'Refused', receipt)
									},
								],
								[
									'unreachable',
									() => {
										model.invalidate('unreachable', 'Refused', receipt)
									},
								],
								['absent', () => model.fill('reachable', undefined)],
							]).get(String(subject.answer))?.()
							model.abort(receipt)
						},
					],
					[
						'accept',
						() => {
							model.accept(receipt)
							model.invalidate('reachable', 'Later refusal')
						},
					],
					[
						'clear',
						() => {
							model.clear()
							model.invalidate('reachable', 'Post-clear refusal')
						},
					],
					[
						'abandon',
						() => {
							model.invalidate('reachable', 'Abandoned refusal', receipt)
							model.destroy()
						},
					],
					[
						'destroy',
						() => {
							model.invalidate('reachable', 'Destroyed refusal', receipt)
							model.abort(receipt)
							binding.destroy()
						},
					],
					[
						'prepare',
						() => {
							model.invalidate('reachable', 'Earlier refusal', receipt)
							model.abort(receipt)
							model.fill('reachable', 'Next')
							model.prepare()
							model.invalidate('reachable', 'Pending refusal', requireValue(model.pending))
						},
					],
					[
						'direct',
						() => {
							model.invalidate('reachable', 'External refusal', receipt)
							model.abort(receipt)
						},
					],
				]).get(String(subject.ending))?.()
				await Promise.resolve()
				const expectedTarget = subject.answer === 'reveal' ? behind : reachable
				const target =
					document.activeElement === expectedTarget
						? 'refused'
						: document.activeElement === before
							? 'kept'
							: 'other'
				cases.push({
					label: Object.values(subject).join('/'),
					subject,
					observed: { target, revealed: reveals.count > 0 ? 'yes' : 'no' },
				})
			} finally {
				binding.destroy()
				model.destroy()
				fixture.destroy()
			}
		}

		const distinct = filterMatrixDistinct(cases)
		expect(distinct.length).toBe(cases.length)
		expect(scanMatrixCases(matrix, distinct, 'ruled')).toStrictEqual([])
		expect(scanMatrixCases(matrix, distinct, 'today')).toStrictEqual([])
	})

	it('catches a dropped row, a conflicting row, an unlisted axis value, and an unreached row', () => {
		const dropped = dropMatrixRow(matrix, 'refusal-1')
		const conflicted = appendMatrixConflict(matrix, 'refusal-1', 'target', 'kept')
		const withoutDirect = REFUSAL_SUBJECTS.filter((subject) => subject.ending !== 'direct')

		expect(scanMatrixSilent(dropped, REFUSAL_SUBJECTS, 'target', 'ruled').length).toBeGreaterThan(0)
		expect(scanMatrix(conflicted).some((finding) => finding.rule === 'conflict')).toBe(true)
		expect(
			scanMatrixUnlisted(matrix, 'ending', ['unlisted_ending']).map((finding) => finding.id),
		).toStrictEqual(['unlisted_ending'])
		expect(
			scanMatrixIdle(matrix, withoutDirect, 'ruled').map((finding) => finding.id),
		).toStrictEqual(['refusal-22'])
	})
})

describe('sentence decision matrix', () => {
	const matrix = parseMatrix('sentence', sentenceMatrixMarkdown)

	it('passes structural validation, axis coverage, silence, idle checks, and real browser parity', () => {
		expect(scanMatrix(matrix)).toStrictEqual([])
		for (const [axis, values] of Object.entries(SENTENCE_AXES)) {
			expect(scanMatrixUnlisted(matrix, axis, values)).toStrictEqual([])
		}
		for (const outcome of ['words', 'times']) {
			expect(scanMatrixSilent(matrix, SENTENCE_SUBJECTS, outcome, 'ruled')).toStrictEqual([])
		}
		expect(scanMatrixIdle(matrix, SENTENCE_SUBJECTS, 'ruled')).toStrictEqual([])
		expect(scanMatrixIdle(matrix, SENTENCE_SUBJECTS, 'today')).toStrictEqual([])

		const probe = document.createElement('input')
		probe.type = 'number'
		probe.step = '2'
		probe.value = '3'
		const platformStep = probe.validationMessage

		const boxProbe = document.createElement('input')
		boxProbe.type = 'checkbox'
		boxProbe.required = true
		const platformRequired = boxProbe.validationMessage

		const wordsMap = new Map<string, string>([
			['Enter a valid count.', 'sentence'],
			['At least 5.', 'override'],
			['At least 5. | Whole number only.', 'override'],
			['Must be at least 5', 'default'],
			['Must be at least 5 | Must be an integer', 'default'],
			[platformStep, 'native'],
			[`${platformRequired} | ${platformRequired}`, 'native'],
			['At least 5. | Use a permitted value for this step', 'override-and-native'],
			['Must be at least 5 | Use a permitted value for this step', 'default-and-native'],
			['Own custom words.', 'own'],
			['Own server words.', 'own'],
			['Own authored words.', 'own'],
		])

		const rulesByFailure = new Map<string, FieldRule>([
			['one-rule', { minimum: 5 }],
			['two-rules', { minimum: 5, integer: true }],
			['rule-and-native', { minimum: 5 }],
			['custom', { custom: () => 'Own custom words.' }],
		])

		const markupByFailure = new Map<string, string>([
			['one-rule', '<form><input name="count" type="number"><div data-summary></div></form>'],
			[
				'two-rules',
				'<form><input name="count" type="number" step="any"><div data-summary></div></form>',
			],
			[
				'native',
				'<form><input name="count" type="number" step="2"><div data-summary></div></form>',
			],
			[
				'native-group',
				'<form><input name="count" type="checkbox" value="a" required><input name="count" type="checkbox" value="b" required><div data-summary></div></form>',
			],
			[
				'rule-and-native',
				'<form><input name="count" type="number" min="5" step="2"><div data-summary></div></form>',
			],
			['custom', '<form><input name="count" type="number"><div data-summary></div></form>'],
			['invalidate', '<form><input name="count" type="number"><div data-summary></div></form>'],
			['authored', '<form><input name="count" type="number"><div data-summary></div></form>'],
		])

		const valueByFailure = new Map<string, number>([
			['one-rule', 2],
			['two-rules', 2.5],
			['native', 3],
			['rule-and-native', 2],
			['custom', 6],
			['invalidate', 6],
			['authored', 6],
		])

		const cases: MatrixCase[] = []
		for (const subject of SENTENCE_SUBJECTS) {
			const source = String(subject.source)
			const failure = String(subject.failure)
			const rule = rulesByFailure.get(failure)
			const fixture = createMarkupForm(requireValue(markupByFailure.get(failure)))
			const summary = requireValue(fixture.element.querySelector<HTMLElement>('[data-summary]'))
			const seed = valueByFailure.get(failure)
			const field: FormField =
				failure === 'native-group'
					? {
							control: 'checkbox',
							name: 'count',
							label: 'Count',
							choices: [
								{ value: 'a', label: 'A' },
								{ value: 'b', label: 'B' },
							],
							...(source === 'message' ? { message: 'Enter a valid count.' } : {}),
						}
					: {
							control: 'number',
							name: 'count',
							label: 'Count',
							...(source === 'message' ? { message: 'Enter a valid count.' } : {}),
							...(rule === undefined ? {} : { rule }),
						}
			const model = createForm(
				{ fields: [field] },
				{
					...(seed === undefined ? {} : { values: { count: seed } }),
					...(source === 'messages'
						? { messages: { minimum: 'At least {limit}.', integer: 'Whole number only.' } }
						: {}),
				},
			)
			const binding = createFormBinding(fixture.element, model, { summary })
			try {
				const input = readNativeInput(fixture.host, 'count')
				new Map<string, () => void>([
					[
						'invalidate',
						() => {
							model.invalidate('count', 'Own server words.')
						},
					],
					[
						'authored',
						() => {
							input.setCustomValidity('Own authored words.')
							binding.refresh()
						},
					],
				]).get(failure)?.()
				model.touch('count')

				const feedback = requireValue(fixture.host.querySelector('[data-form-feedback="count"]'))
				const feedbackLines = (feedback.textContent ?? '').split('\n').filter((line) => line !== '')
				const summaryLines = Array.from(summary.querySelectorAll('li'), (entry) =>
					(entry.textContent ?? '').replace(/^Count: /u, ''),
				)
				expect([...new Set(summaryLines)]).toStrictEqual(feedbackLines)

				const words = wordsMap.get(summaryLines.join(' | ')) ?? 'unexpected'
				const times =
					summaryLines.length === 1 ? 'one' : summaryLines.length === 2 ? 'two' : 'unexpected'
				cases.push({
					label: `${source}/${failure}`,
					subject,
					observed: { words, times },
				})
			} finally {
				binding.destroy()
				model.destroy()
				fixture.destroy()
			}
		}

		const distinct = filterMatrixDistinct(cases)
		expect(distinct.length).toBe(cases.length)
		expect(scanMatrixCases(matrix, distinct, 'ruled')).toStrictEqual([])
		expect(scanMatrixCases(matrix, distinct, 'today')).toStrictEqual([])
	})

	it('catches a dropped row, a conflicting row, an unlisted axis value, and an unreached row', () => {
		const dropped = dropMatrixRow(matrix, 'sentence-1')
		const conflicted = appendMatrixConflict(matrix, 'sentence-1', 'times', 'two')
		const withoutAuthored = SENTENCE_SUBJECTS.filter((subject) => subject.failure !== 'authored')
		const withoutDefaultNative = SENTENCE_SUBJECTS.filter(
			(subject) => !(subject.source === 'default' && subject.failure === 'rule-and-native'),
		)

		expect(scanMatrixSilent(dropped, SENTENCE_SUBJECTS, 'words', 'ruled').length).toBeGreaterThan(0)
		expect(scanMatrix(conflicted).some((finding) => finding.rule === 'conflict')).toBe(true)
		expect(
			scanMatrixUnlisted(matrix, 'source', ['unlisted_source']).map((finding) => finding.id),
		).toStrictEqual(['unlisted_source'])
		expect(
			scanMatrixIdle(matrix, withoutDefaultNative, 'ruled').map((finding) => finding.id),
		).toStrictEqual(['sentence-8'])
		expect(scanMatrixIdle(matrix, withoutAuthored, 'ruled')).toStrictEqual([])
	})
})
