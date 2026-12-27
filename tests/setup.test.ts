import type { FormValues } from '@src/core'
import {
	FIELD_CONTROLS,
	Form,
	RULE_MESSAGES,
	appliesRule,
	auditSchema,
	evaluateField,
	isFormError,
	matchesField,
	serializeForm,
} from '@src/core'
import { isArray, isString, STRING_LIMIT, TEXT_LIMIT } from '@orkestrel/contract'
import { describe, expect, it } from 'vitest'
import {
	ANSWER_CASES,
	CHANGED_CASES,
	CoreScenarioHarness,
	MATRIX_FIELDS,
	MATRIX_RULES,
	MATRIX_VALUES,
	PRESENTATION_AXES,
	PRESENTATION_SUBJECTS,
	PROJECTION_AXES,
	PROJECTION_SUBJECTS,
	RULE_APPLICABILITY,
	STRING_FIELDS,
	ValidationCounter,
	ValidationGate,
	ValidationSequence,
	buildCoreStateScenarios,
	collectCoreMatrixCases,
	collectStrings,
	countLeaves,
	countText,
	createAccessorMeta,
	createCheckboxLimit,
	createChoiceBudgetSchema,
	createCoreScenarioHarness,
	createFailure,
	createFailureSchema,
	createFieldBudgetSchema,
	createGroupBudgetSchema,
	createListValidator,
	createMatrixCase,
	createMatrixField,
	createMaximumCase,
	createMinimumCase,
	createNameBudgetCases,
	createNodeBudgetSchema,
	createNodePopulationSchema,
	createProjectionSubject,
	createRepeatValidator,
	createSequenceValidator,
	createStringBudgetCases,
	createTextBudgetSchema,
	createTextPopulationSchema,
	driveCoreMatrixCase,
	failSerialization,
	matchPassword,
	measureLongest,
	passValidation,
	readCoreLifecycleState,
	readList,
	receiveAbandonment,
	refusalsOf,
	validateAddress,
	validateAddresses,
	validateBusiness,
	validateViewName,
} from './setup.js'

const BOUNDARY_STRING = 'x'.repeat(STRING_LIMIT)
const OVERSIZED_STRING = 'x'.repeat(STRING_LIMIT + 1)

describe('answer and change tables', () => {
	it('marks every falsy answer as answered and every blank string as unanswered', () => {
		const answered = ANSWER_CASES.filter((entry) => entry.answer).map((entry) => entry.value)
		const refused = ANSWER_CASES.filter((entry) => !entry.answer).map((entry) => entry.value)
		const keys = ANSWER_CASES.map((entry) => String(JSON.stringify(entry.value)))

		expect(new Set(keys).size).toBe(ANSWER_CASES.length)
		expect(answered.length).toBeGreaterThan(0)
		expect(refused.length).toBeGreaterThan(0)
		expect(answered).toContainEqual([])
		expect(answered).toContain(false)
		expect(answered).toContain(0)
		expect(refused).toContain('')
		expect(refused).toContain(undefined)
		expect(
			refused.some((value) => isString(value) && value.length > 0 && value.trim().length === 0),
		).toBe(true)
	})

	it('covers every presence and content difference over names both records can carry', () => {
		for (const entry of CHANGED_CASES) {
			const held = new Set([...Object.keys(entry.current), ...Object.keys(entry.opened)])

			expect({
				names: entry.names,
				held: entry.names.filter((name) => !held.has(name)),
				repeated: entry.names.length - new Set(entry.names).size,
			}).toStrictEqual({ names: entry.names, held: [], repeated: 0 })
		}

		expect(CHANGED_CASES.some((entry) => entry.names.length === 0)).toBe(true)
		expect(
			CHANGED_CASES.some((entry) =>
				entry.names.some(
					(name) => Object.hasOwn(entry.current, name) && !Object.hasOwn(entry.opened, name),
				),
			),
		).toBe(true)
		expect(
			CHANGED_CASES.some((entry) =>
				entry.names.some(
					(name) => !Object.hasOwn(entry.current, name) && Object.hasOwn(entry.opened, name),
				),
			),
		).toBe(true)
		expect(
			CHANGED_CASES.some((entry) =>
				entry.names.some((name) => {
					const current = entry.current[name]
					const opened = entry.opened[name]
					return current !== undefined && opened !== undefined && isArray(current)
				}),
			),
		).toBe(true)
	})
})

describe('control fixtures', () => {
	it('leaves length alone to refuse an oversized string on every listed field', () => {
		const open = STRING_FIELDS.filter((field) => field.control === 'select')

		expect(new Set(STRING_FIELDS.map((field) => field.control)).size).toBe(STRING_FIELDS.length)
		expect(open.length).toBeGreaterThan(0)

		for (const field of open) {
			// An empty choice list plus `open` leaves membership unable to refuse, so this row's
			// oversized refusal can only be the string ceiling the consuming sweep names.
			expect({
				choices: field.choices.length,
				accepts: matchesField(field, BOUNDARY_STRING),
			}).toStrictEqual({ choices: 0, accepts: true })
		}

		expect(STRING_FIELDS.some((field) => matchesField(field, BOUNDARY_STRING))).toBe(true)
		expect(STRING_FIELDS.every((field) => !matchesField(field, OVERSIZED_STRING))).toBe(true)
	})

	it('pairs every control with a sound field and a value that control accepts', () => {
		for (const control of FIELD_CONTROLS) {
			const field = MATRIX_FIELDS[control]

			expect({
				control,
				declared: field.control,
				faults: auditSchema({ fields: [field] }),
				accepts: matchesField(field, MATRIX_VALUES[control]),
			}).toStrictEqual({ control, declared: control, faults: [], accepts: true })
		}
	})

	it('sweeps every rule the package declares against a row for every control', () => {
		expect(Object.keys(RULE_MESSAGES).sort()).toStrictEqual([...MATRIX_RULES].sort())
		expect(new Set(MATRIX_RULES).size).toBe(MATRIX_RULES.length)
		expect(Object.keys(RULE_APPLICABILITY).sort()).toStrictEqual([...FIELD_CONTROLS].sort())
	})

	it('carries the authored rule onto its control row and separates the pair it returns', () => {
		for (const control of FIELD_CONTROLS) {
			for (const rule of MATRIX_RULES) {
				const [authored, passing, failing] = createMatrixCase(control, rule)
				const field = createMatrixField(control, authored)

				// The builders own the pair, and `evaluateField` is what says the pair is a pair: the
				// passing value carries no failure and the failing value carries this rule's, wherever
				// the rule applies to the control at all.
				expect({
					control,
					rule,
					field,
					passing: evaluateField(field, passing, {}).map((error) => error.rule),
					failing: evaluateField(field, failing, {}).map((error) => error.rule),
				}).toStrictEqual({
					control,
					rule,
					field: { ...MATRIX_FIELDS[control], rule: authored },
					passing: [],
					failing: appliesRule(control, rule) ? [rule] : [],
				})
			}
		}
	})
})

describe('budget fixtures', () => {
	it('produces exactly the requested cardinality of distinct entries in a sound schema', () => {
		const fields = createFieldBudgetSchema(7)
		const groups = createGroupBudgetSchema(5)
		const offered = createChoiceBudgetSchema(9)
		const choices = offered.fields.flatMap((field) =>
			field.control === 'select' ? field.choices : [],
		)

		expect(fields.fields).toHaveLength(7)
		expect(new Set(fields.fields.map((field) => field.name)).size).toBe(7)
		expect(auditSchema(fields)).toStrictEqual([])

		expect(groups.groups ?? []).toHaveLength(5)
		expect(new Set((groups.groups ?? []).map((group) => group.name)).size).toBe(5)
		expect(auditSchema(groups)).toStrictEqual([])

		expect(choices).toHaveLength(9)
		expect(new Set(choices.map((choice) => choice.value)).size).toBe(9)
		expect(auditSchema(offered)).toStrictEqual([])
	})

	it('places the requested length at one site per case and leaves each schema otherwise sound', () => {
		for (const cases of [createNameBudgetCases(40), createStringBudgetCases(40)]) {
			const shapes = cases.map((entry) => JSON.stringify(serializeForm(entry.schema)))

			expect(new Set(cases.map((entry) => entry.label)).size).toBe(cases.length)
			expect(new Set(shapes).size).toBe(cases.length)

			for (const entry of cases) {
				expect({
					label: entry.label,
					faults: auditSchema(entry.schema),
					longest: measureLongest(entry.schema),
				}).toStrictEqual({ label: entry.label, faults: [], longest: 40 })
			}
		}
	})

	it('retains exactly the requested code units while clamping each string to the ceiling', () => {
		expect(countText(createTextBudgetSchema(40_000))).toBe(40_000)
		expect(countText(createTextBudgetSchema(TEXT_LIMIT))).toBe(TEXT_LIMIT)
		expect(countText(createTextBudgetSchema(TEXT_LIMIT + 1))).toBe(TEXT_LIMIT + 1)
		expect(measureLongest(createTextBudgetSchema(TEXT_LIMIT + 1))).toBeLessThanOrEqual(STRING_LIMIT)
	})

	it('charges a metadata key its spelling and a declared rule nothing', () => {
		const plain = createTextPopulationSchema('m'.repeat(64), false)
		const ruled = createTextPopulationSchema('m'.repeat(64), true)

		expect(countText(plain)).toBe(TEXT_LIMIT)
		expect(countText(createTextPopulationSchema('m'.repeat(65), false))).toBe(TEXT_LIMIT + 1)
		expect(countText(ruled)).toBe(TEXT_LIMIT)
		expect(plain.fields.some((field) => field.rule !== undefined)).toBe(false)
		expect(ruled.fields.some((field) => field.rule !== undefined)).toBe(true)
	})

	it('scales metadata leaves one for one above a reserved overhead and clamps below it', () => {
		expect(countLeaves(createNodeBudgetSchema(10)) - countLeaves(createNodeBudgetSchema(9))).toBe(1)
		expect(countLeaves(createNodeBudgetSchema(65)) - countLeaves(createNodeBudgetSchema(64))).toBe(
			1,
		)
		expect(countLeaves(createNodeBudgetSchema(9))).toBe(0)
		expect(countLeaves(createNodeBudgetSchema(3))).toBe(0)
		expect(
			createNodeBudgetSchema(64).fields.every((field) => field.rule?.custom !== undefined),
		).toBe(true)
	})

	it('adds one leaf for the extra key and none for a longer key spelling', () => {
		const plain = countLeaves(createNodePopulationSchema('m', false))

		expect(countLeaves(createNodePopulationSchema('m', true)) - plain).toBe(1)
		expect(countLeaves(createNodePopulationSchema('renamed', false))).toBe(plain)
	})

	it('selects every offered choice and sizes each entry to the requested length', () => {
		const [field, value] = createCheckboxLimit(5)
		const [sized, sizedValue] = createCheckboxLimit(3, 16)
		const choices = field.control === 'checkbox' ? field.choices : []

		expect(choices).toHaveLength(5)
		expect(new Set(choices.map((choice) => choice.value)).size).toBe(5)
		expect(readList(value)).toStrictEqual(choices.map((choice) => choice.value))
		expect(matchesField(field, value)).toBe(true)

		expect(readList(sizedValue).map((entry) => entry.length)).toStrictEqual([16, 16, 16])
		expect(new Set(readList(sizedValue)).size).toBe(3)
		expect(matchesField(sized, sizedValue)).toBe(true)
	})
})

describe('custom validator fixtures', () => {
	it('answers from a script that clamps to its last entry and restarts per validator', () => {
		const flaky = createSequenceValidator(['Not yet', 'Still not', true])
		const answers = [
			flaky(undefined, {}),
			flaky(undefined, {}),
			flaky(undefined, {}),
			flaky(undefined, {}),
		]
		const fresh = createSequenceValidator(['Not yet', 'Still not', true])

		expect(answers).toStrictEqual(['Not yet', 'Still not', true, true])
		expect(fresh(undefined, {})).toBe('Not yet')
		expect(createSequenceValidator([])(undefined, {})).toBe(true)
		expect(passValidation()).toBe(true)
	})

	it('covers minimum and maximum control bounds directly across every field control', () => {
		for (const control of FIELD_CONTROLS) {
			const [minRule, minPass, minFail] = createMinimumCase(control)
			const [maxRule, maxPass, maxFail] = createMaximumCase(control)
			const minField = createMatrixField(control, minRule)
			const maxField = createMatrixField(control, maxRule)

			expect(evaluateField(minField, minPass, {})).toStrictEqual([])
			expect(evaluateField(minField, minFail, {}).map((error) => error.rule)).toStrictEqual(
				appliesRule(control, 'minimum') ? ['minimum'] : [],
			)
			expect(evaluateField(maxField, maxPass, {})).toStrictEqual([])
			expect(evaluateField(maxField, maxFail, {}).map((error) => error.rule)).toStrictEqual(
				appliesRule(control, 'maximum') ? ['maximum'] : [],
			)
		}
	})

	it('exposes ValidationSequence, ValidationGate, and ValidationCounter state helpers', () => {
		const sequence = new ValidationSequence(['First', true])
		expect([sequence.next(), sequence.next(), sequence.next()]).toStrictEqual(['First', true, true])

		const gate = new ValidationGate()
		const error = new Error('boom')
		expect(gate.active).toBe(false)
		expect(gate.error).toBeUndefined()
		gate.active = true
		gate.error = error
		expect(gate.active).toBe(true)
		expect(gate.error).toBe(error)

		const counter = new ValidationCounter()
		expect(counter.count).toBe(0)
		expect([counter.next(), counter.next(), counter.count]).toStrictEqual([1, 2, 2])
	})

	it('constructs validator, accessor, serialization, and failure fixture helpers', () => {
		const boom = new Error('boom')
		expect(() => createFailure(boom)()).toThrow(boom)

		const seen: FormValues[] = []
		const repeat = createRepeatValidator(seen)
		expect(repeat('secret', { repeat: 'secret' })).toBe(true)
		expect(repeat('secret', { repeat: 'other' })).toBe('Both entries must match')
		expect(seen).toHaveLength(2)

		const listCalls: unknown[] = []
		const listValidator = createListValidator(listCalls)
		expect(listValidator(['a'], {})).toBe('List review')
		expect(listCalls).toStrictEqual([['a']])

		expect(createAccessorMeta().icon).toBe('mail')
		expect(failSerialization()).toBe('Never serialize me')

		const failureSchema = createFailureSchema(boom)
		expect(() => failureSchema.fields[0]?.meta).toThrow(boom)

		expect(
			collectStrings({ label: 'Sign up', fields: [{ control: 'text', name: 'email' }] }),
		).toEqual(expect.arrayContaining(['Sign up', 'email']))
	})

	it('validates domain rule helpers for address, password, business, and address lists', () => {
		expect(validateAddress(undefined, { subscribe: true })).toBe('Tell us where to write')
		expect(validateAddress('123 Main', { subscribe: true })).toBe(true)
		expect(validateAddress(undefined, { subscribe: false })).toBe(true)

		expect(matchPassword('secret', { password: 'secret' })).toBe(true)
		expect(matchPassword('wrong', { password: 'secret' })).toBe('Both passwords must match')

		expect(validateBusiness(undefined, { account: 'business' })).toBe('A VAT number is required')
		expect(validateBusiness('VAT123', { account: 'business' })).toBe(true)
		expect(validateBusiness(undefined, { account: 'personal' })).toBe(true)

		expect(validateAddresses('ada@example.com, grace@example.com')).toBe(true)
		expect(validateAddresses('ada@example.com, invalid')).toBe('Every address must be valid')
		expect(validateAddresses(42)).toBe(true)

		expect(validateViewName('All')).toBe('That name is taken.')
		expect(validateViewName('Inbox')).toBe(true)
	})

	it('records form refusals and abandonment outcomes across lifecycle states', async () => {
		const editing = new Form({ fields: [{ control: 'text', name: 'nickname' }] })
		expect(refusalsOf(editing)).toStrictEqual([
			'none',
			'none',
			'none',
			'none',
			'none',
			'none',
			'none',
		])
		expect(editing.submit().success).toBe(true)
		expect(await receiveAbandonment(editing)).toBeUndefined()

		const abandoned = new Form({ fields: [{ control: 'text', name: 'nickname' }] })
		abandoned.destroy()
		expect(refusalsOf(abandoned)).toStrictEqual([
			'ABANDONED',
			'ABANDONED',
			'ABANDONED',
			'ABANDONED',
			'ABANDONED',
			'ABANDONED',
			'ABANDONED',
		])
		const reason = await receiveAbandonment(abandoned)
		expect(isFormError(reason) && reason.code === 'ABANDONED').toBe(true)
	})
})

describe('core matrix and scenario fixtures', () => {
	it('builds one distinct presentation subject per combination of the axis values', () => {
		const labels = PRESENTATION_SUBJECTS.map((subject) => Object.values(subject).join('/'))
		const size = Object.values(PRESENTATION_AXES).reduce(
			(total, values) => total * values.length,
			1,
		)
		expect(new Set(labels).size).toBe(size)
		expect(labels).toHaveLength(size)
	})

	it('builds distinct projection subjects covering every declared axis value', () => {
		const labels = PROJECTION_SUBJECTS.map((subject) => Object.values(subject).join('/'))
		expect(new Set(labels).size).toBe(PROJECTION_SUBJECTS.length)
		for (const [axis, values] of Object.entries(PROJECTION_AXES)) {
			const seen = new Set(PROJECTION_SUBJECTS.map((subject) => String(subject[axis])))
			expect([...values].filter((value) => !seen.has(value))).toStrictEqual([])
		}
		expect(createProjectionSubject({ control: 'email' })).toStrictEqual({
			control: 'email',
			population: 'one',
			constraint: 'plain',
			value: 'default',
			enablement: 'enabled',
			association: 'descendant',
			moment: 'at-read',
		})
	})

	it('drives CoreScenarioHarness and reads CoreLifecycleState accurately', () => {
		const harness = createCoreScenarioHarness()
		try {
			expect(harness).toBeInstanceOf(CoreScenarioHarness)
			expect(readCoreLifecycleState(harness.form)).toBe('editing')
			harness.prepareValid()
			expect(harness.receipt).toBeDefined()
			expect(readCoreLifecycleState(harness.form)).toBe('pending')
			harness.arrange('abandoned')
			expect(readCoreLifecycleState(harness.form)).toBe('abandoned')
		} finally {
			harness.destroy()
		}
	})

	it('drives single and collective core matrix cases and builds state scenarios', () => {
		const observed = driveCoreMatrixCase({
			surface: 'core',
			from: 'editing',
			event: 'prepare',
			valid: 'yes',
			receipt: 'absent',
		})
		expect(observed.observed).toStrictEqual({ to: 'pending', outcome: 'prepared' })
		expect(collectCoreMatrixCases().length).toBeGreaterThan(0)
		expect(buildCoreStateScenarios().length).toBeGreaterThan(0)
	})
})
