import type { JSONValue } from '@orkestrel/contract'
import type { MatrixCase, MatrixSubject, StateScenario } from '@orkestrel/test'
import { buildMatrixSubjects } from '@orkestrel/test'
import {
	attempt,
	isArray,
	isRecord,
	isString,
	NODE_LIMIT,
	STRING_LIMIT,
	TEXT_LIMIT,
} from '@orkestrel/contract'
import type {
	FieldControl,
	FieldError,
	FieldRule,
	FieldRuleName,
	FieldValidator,
	FieldValue,
	Form,
	FormField,
	FormInterface,
	FormSchema,
	FormStatus,
	FormSubmission,
	FormValues,
} from '@src/core'
import { createForm, EMAIL_PATTERN, FORM_STATUSES, isFormError, serializeForm } from '@src/core'

export interface AnswerCase {
	readonly answer: boolean
	readonly value: FieldValue | undefined
}

export interface ChangedCase {
	readonly current: FormValues
	readonly names: readonly string[]
	readonly opened: FormValues
}

export interface SchemaCase {
	readonly label: string
	readonly schema: FormSchema
}

export const ANSWER_CASES: readonly AnswerCase[] = [
	{ value: '', answer: false },
	{ value: ' ', answer: false },
	{ value: '\t', answer: false },
	{ value: 'a', answer: true },
	{ value: [], answer: true },
	{ value: ['x'], answer: true },
	{ value: false, answer: true },
	{ value: 0, answer: true },
	{ value: undefined, answer: false },
]

export const CHANGED_CASES: readonly ChangedCase[] = [
	{ current: { answer: 'new' }, opened: { answer: 'old' }, names: ['answer'] },
	{ current: { answer: 'old' }, opened: { answer: 'old' }, names: [] },
	{ current: {}, opened: { answer: 'old' }, names: ['answer'] },
	{ current: { answer: 'new' }, opened: {}, names: ['answer'] },
	{ current: { answer: ['one', 'two'] }, opened: { answer: ['one', 'three'] }, names: ['answer'] },
	{ current: { answer: [] }, opened: {}, names: [] },
	{ current: {}, opened: { answer: [] }, names: [] },
	{ current: { answer: ['one'] }, opened: {}, names: ['answer'] },
	{ current: {}, opened: { answer: ['one'] }, names: ['answer'] },
	{ current: { answer: [] }, opened: { answer: '' }, names: ['answer'] },
	{ current: { answer: '' }, opened: {}, names: ['answer'] },
]

export const STRING_FIELDS: readonly FormField[] = [
	{ control: 'text', name: 'text' },
	{ control: 'editor', name: 'editor' },
	{ control: 'password', name: 'password' },
	{ control: 'date', name: 'date' },
	{ control: 'time', name: 'time' },
	{ control: 'datetime', name: 'datetime' },
	{ control: 'color', name: 'color' },
	{ control: 'select', name: 'select', choices: [], open: true },
]

export const MATRIX_RULES: readonly FieldRuleName[] = [
	'required',
	'minimum',
	'maximum',
	'step',
	'pattern',
	'email',
	'url',
	'integer',
	'alphanumeric',
]

export const RULE_APPLICABILITY: Readonly<
	Record<FieldControl, Readonly<Record<FieldRuleName, boolean>>>
> = {
	text: {
		required: true,
		minimum: true,
		maximum: true,
		step: false,
		pattern: true,
		email: true,
		url: true,
		integer: true,
		alphanumeric: true,
	},
	editor: {
		required: true,
		minimum: true,
		maximum: true,
		step: false,
		pattern: true,
		email: true,
		url: true,
		integer: true,
		alphanumeric: true,
	},
	password: {
		required: true,
		minimum: true,
		maximum: true,
		step: false,
		pattern: true,
		email: true,
		url: true,
		integer: true,
		alphanumeric: true,
	},
	number: {
		required: true,
		minimum: true,
		maximum: true,
		step: true,
		pattern: false,
		email: false,
		url: false,
		integer: true,
		alphanumeric: false,
	},
	date: {
		required: true,
		minimum: true,
		maximum: true,
		step: false,
		pattern: true,
		email: true,
		url: true,
		integer: true,
		alphanumeric: true,
	},
	time: {
		required: true,
		minimum: true,
		maximum: true,
		step: false,
		pattern: true,
		email: true,
		url: true,
		integer: true,
		alphanumeric: true,
	},
	datetime: {
		required: true,
		minimum: true,
		maximum: true,
		step: false,
		pattern: true,
		email: true,
		url: true,
		integer: true,
		alphanumeric: true,
	},
	color: {
		required: true,
		minimum: false,
		maximum: false,
		step: false,
		pattern: true,
		email: true,
		url: true,
		integer: true,
		alphanumeric: true,
	},
	confirm: {
		required: true,
		minimum: false,
		maximum: false,
		step: false,
		pattern: false,
		email: false,
		url: false,
		integer: false,
		alphanumeric: false,
	},
	select: {
		required: true,
		minimum: false,
		maximum: false,
		step: false,
		pattern: true,
		email: true,
		url: true,
		integer: true,
		alphanumeric: true,
	},
	checkbox: {
		required: true,
		minimum: true,
		maximum: true,
		step: false,
		pattern: false,
		email: false,
		url: false,
		integer: false,
		alphanumeric: false,
	},
	list: {
		required: true,
		minimum: true,
		maximum: true,
		step: false,
		pattern: true,
		email: true,
		url: true,
		integer: true,
		alphanumeric: true,
	},
	file: {
		required: true,
		minimum: true,
		maximum: true,
		step: false,
		pattern: false,
		email: false,
		url: false,
		integer: false,
		alphanumeric: false,
	},
}

export const MATRIX_FIELDS: Readonly<Record<FieldControl, FormField>> = {
	text: { control: 'text', name: 'text' },
	editor: { control: 'editor', name: 'editor' },
	password: { control: 'password', name: 'password' },
	number: { control: 'number', name: 'number' },
	date: { control: 'date', name: 'date' },
	time: { control: 'time', name: 'time' },
	datetime: { control: 'datetime', name: 'datetime' },
	color: { control: 'color', name: 'color' },
	confirm: { control: 'confirm', name: 'confirm' },
	select: {
		control: 'select',
		name: 'select',
		choices: [{ value: 'choice', label: 'Choice' }],
	},
	checkbox: {
		control: 'checkbox',
		name: 'checkbox',
		choices: [
			{ value: 'one', label: 'One' },
			{ value: 'two', label: 'Two' },
		],
	},
	list: { control: 'list', name: 'list' },
	file: { control: 'file', name: 'file', multiple: true },
}

export const MATRIX_VALUES: Readonly<Record<FieldControl, FieldValue>> = {
	text: 'text',
	editor: 'editor',
	password: 'password',
	number: 2,
	date: '2026-08-15',
	time: '09:30',
	datetime: '2026-08-15T09:30',
	color: '#336699',
	confirm: true,
	select: 'choice',
	checkbox: ['one'],
	list: ['one'],
	file: ['one.txt'],
}

export function createMatrixField(control: FieldControl, rule: FieldRule): FormField {
	const field = MATRIX_FIELDS[control]
	return { ...field, rule }
}

export function createMinimumCase(
	control: FieldControl,
): readonly [FieldRule, FieldValue, FieldValue] {
	switch (control) {
		case 'text':
		case 'editor':
		case 'password':
			return [{ minimum: 2 }, 'ab', 'a']
		case 'number':
			return [{ minimum: 2 }, 2, 1]
		case 'date':
			return [{ minimum: '2026-08-15' }, '2026-08-15', '2026-08-14']
		case 'time':
			return [{ minimum: '09:30' }, '09:30', '09:29']
		case 'datetime':
			return [{ minimum: '2026-08-15T09:30' }, '2026-08-15T09:30', '2026-08-15T09:29']
		case 'checkbox':
		case 'list':
			return [{ minimum: 2 }, ['one', 'two'], ['one']]
		case 'file':
			return [{ minimum: 2 }, ['one.txt', 'two.txt'], ['one.txt']]
		case 'color':
		case 'confirm':
		case 'select':
			return [{ minimum: 99 }, MATRIX_VALUES[control], MATRIX_VALUES[control]]
	}
}

export function createMaximumCase(
	control: FieldControl,
): readonly [FieldRule, FieldValue, FieldValue] {
	switch (control) {
		case 'text':
		case 'editor':
		case 'password':
			return [{ maximum: 2 }, 'ab', 'abc']
		case 'number':
			return [{ maximum: 2 }, 2, 3]
		case 'date':
			return [{ maximum: '2026-08-15' }, '2026-08-15', '2026-08-16']
		case 'time':
			return [{ maximum: '09:30' }, '09:30', '09:31']
		case 'datetime':
			return [{ maximum: '2026-08-15T09:30' }, '2026-08-15T09:30', '2026-08-15T09:31']
		case 'checkbox':
		case 'list':
			return [{ maximum: 1 }, ['one'], ['one', 'two']]
		case 'file':
			return [{ maximum: 1 }, ['one.txt'], ['one.txt', 'two.txt']]
		case 'color':
		case 'confirm':
		case 'select':
			return [{ maximum: 0 }, MATRIX_VALUES[control], MATRIX_VALUES[control]]
	}
}

export function createMatrixCase(
	control: FieldControl,
	rule: FieldRuleName,
): readonly [FieldRule, FieldValue | undefined, FieldValue | undefined] {
	if (control === 'list' && ['pattern', 'email', 'url', 'integer', 'alphanumeric'].includes(rule)) {
		const [constraint, valid, invalid] = createMatrixCase('text', rule)
		return [
			constraint,
			typeof valid === 'string' ? [valid] : undefined,
			typeof invalid === 'string' ? [invalid] : undefined,
		]
	}
	switch (rule) {
		case 'required':
			return [{ required: true }, MATRIX_VALUES[control], undefined]
		case 'minimum':
			return createMinimumCase(control)
		case 'maximum':
			return createMaximumCase(control)
		case 'step':
			return [{ step: 2 }, 4, 3]
		case 'pattern':
			return [{ pattern: '^match$' }, 'match', 'miss']
		case 'email':
			return [{ email: true }, 'ada@example.com', 'invalid']
		case 'url':
			return [{ url: true }, 'https://example.com', 'invalid']
		case 'integer':
			return control === 'number' ? [{ integer: true }, 42, 4.2] : [{ integer: true }, '42', '4.2']
		case 'alphanumeric':
			return [{ alphanumeric: true }, 'Ada42', 'Ada 42']
	}
}

export function createFieldBudgetSchema(count: number): FormSchema {
	return {
		fields: Array.from({ length: count }, (_, index): FormField => ({
			control: 'text',
			name: `field${index}`,
		})),
	}
}

export function createGroupBudgetSchema(count: number): FormSchema {
	return {
		groups: Array.from({ length: count }, (_, index) => ({
			name: `group${index}`,
			label: `Group ${index}`,
		})),
		fields: [],
	}
}

export function createChoiceBudgetSchema(count: number): FormSchema {
	return {
		fields: [
			{
				control: 'select',
				name: 'choice',
				choices: Array.from({ length: count }, (_, index) => ({
					value: `choice${index}`,
					label: `Choice ${index}`,
				})),
			},
		],
	}
}

export function createNameBudgetCases(length: number): readonly SchemaCase[] {
	const name = 'n'.repeat(length)

	return [
		{ label: 'schema name', schema: { name, fields: [] } },
		{ label: 'field name', schema: { fields: [{ control: 'text', name }] } },
		{
			label: 'group name',
			schema: { groups: [{ name, label: 'Group' }], fields: [] },
		},
		{
			label: 'group reference',
			schema: {
				groups: [{ name, label: 'Group' }],
				fields: [{ control: 'text', name: 'field', group: name }],
			},
		},
	]
}

export function createStringBudgetCases(length: number): readonly SchemaCase[] {
	const value = 'x'.repeat(length)
	const meta: Record<string, string> = { value }
	const keyed: Record<string, string> = { [value]: 'value' }

	return [
		{ label: 'schema label', schema: { label: value, fields: [] } },
		{ label: 'schema help', schema: { help: value, fields: [] } },
		{
			label: 'group label',
			schema: { groups: [{ name: 'group', label: value }], fields: [] },
		},
		{
			label: 'group help',
			schema: { groups: [{ name: 'group', label: 'Group', help: value }], fields: [] },
		},
		{
			label: 'field label',
			schema: { fields: [{ control: 'text', name: 'field', label: value }] },
		},
		{ label: 'field help', schema: { fields: [{ control: 'text', name: 'field', help: value }] } },
		{
			label: 'placeholder',
			schema: { fields: [{ control: 'text', name: 'field', placeholder: value }] },
		},
		{
			label: 'string default',
			schema: { fields: [{ control: 'text', name: 'field', default: value }] },
		},
		{
			label: 'choice value',
			schema: {
				fields: [{ control: 'select', name: 'field', choices: [{ value, label: 'Choice' }] }],
			},
		},
		{
			label: 'choice label',
			schema: {
				fields: [
					{ control: 'select', name: 'field', choices: [{ value: 'choice', label: value }] },
				],
			},
		},
		{
			label: 'choice help',
			schema: {
				fields: [
					{
						control: 'select',
						name: 'field',
						choices: [{ value: 'choice', label: 'Choice', help: value }],
					},
				],
			},
		},
		{ label: 'mask', schema: { fields: [{ control: 'password', name: 'field', mask: value }] } },
		{
			label: 'accept entry',
			schema: { fields: [{ control: 'file', name: 'field', accept: [value] }] },
		},
		{
			label: 'pattern source',
			schema: { fields: [{ control: 'text', name: 'field', rule: { pattern: value } }] },
		},
		{ label: 'meta key', schema: { fields: [{ control: 'text', name: 'field', meta: keyed }] } },
		{ label: 'meta value', schema: { fields: [{ control: 'text', name: 'field', meta }] } },
	]
}

export function createTextBudgetSchema(length: number): FormSchema {
	const keys = 'abcdefghijklmnop'
	const total = length - 'text'.length - 'f'.length - keys.length
	const meta = Object.fromEntries(
		[...keys].map((key, index) => [
			key,
			'x'.repeat(
				Math.min(STRING_LIMIT, index === 0 ? total : Math.max(0, total - index * STRING_LIMIT)),
			),
		]),
	)

	return { fields: [{ control: 'text', name: 'f', meta }] }
}

export function createTextPopulationSchema(key: string, rule: boolean): FormSchema {
	const keys = 'abcdefghijklmnop'
	const total = TEXT_LIMIT - 'text'.length - 'f'.length - keys.length - 64
	const meta = {
		[key]: '',
		...Object.fromEntries(
			[...keys].map((ballast, index) => [
				ballast,
				'x'.repeat(
					Math.min(STRING_LIMIT, index === 0 ? total : Math.max(0, total - index * STRING_LIMIT)),
				),
			]),
		),
	}

	const field: FormField = rule
		? { control: 'text', name: 'f', meta, rule: {} }
		: { control: 'text', name: 'f', meta }
	return { fields: [field] }
}

export function passValidation(): true {
	return true
}

/**
 * Builds a {@link FieldValidator} that answers each call from a fixed sequence, clamping to the
 * last entry after the sequence is exhausted.
 *
 * @param answers The answer for each call in order; the final entry repeats after exhaustion.
 * @returns A validator whose nth call returns `answers[n]`, clamped to the last index.
 * @example
 * const flaky = createSequenceValidator(['Not yet', true])
 * flaky(undefined, {}) // 'Not yet'
 * flaky(undefined, {}) // true
 * flaky(undefined, {}) // true
 */
export function createSequenceValidator(answers: ReadonlyArray<true | string>): FieldValidator {
	const sequence = new ValidationSequence(answers)
	return sequence.next.bind(sequence)
}

export function createNodeBudgetSchema(count: number): FormSchema {
	const leaves = Math.max(0, count - 9)
	return {
		fields: [
			{
				control: 'text',
				name: 'f',
				meta: { values: Array.from({ length: leaves }, () => 0) },
				rule: { custom: passValidation },
			},
		],
	}
}

export function createNodePopulationSchema(key: string, extra: boolean): FormSchema {
	const values = Array.from({ length: NODE_LIMIT - 8 }, () => 0)
	const meta = extra ? { values, [key]: 0, extra: 0 } : { values, [key]: 0 }
	return { fields: [{ control: 'text', name: 'f', meta }] }
}

export function createCheckboxLimit(
	count: number,
	length?: number,
): readonly [FormField, FieldValue] {
	const choices = Array.from({ length: count }, (_, index) => {
		const suffix = String(index)
		const value = length === undefined ? suffix : `${'x'.repeat(length - suffix.length)}${suffix}`
		return { value, label: suffix }
	})

	return [{ control: 'checkbox', name: 'field', choices }, choices.map((choice) => choice.value)]
}

/** Owns the response position of a scripted custom validator. */
export class ValidationSequence {
	readonly #answers: ReadonlyArray<true | string>
	#position = 0
	constructor(answers: ReadonlyArray<true | string>) {
		this.#answers = answers
	}
	next(): true | string {
		const answer = this.#answers[Math.min(this.#position, this.#answers.length - 1)]
		this.#position += 1
		return answer ?? true
	}
}

/** Holds the test-controlled state of a custom validator. */
export class ValidationGate {
	#active = false
	#error: Error | undefined
	get active(): boolean {
		return this.#active
	}
	set active(value: boolean) {
		this.#active = value
	}
	get error(): Error | undefined {
		return this.#error
	}
	set error(value: Error | undefined) {
		this.#error = value
	}
}

/** Owns the ordinal of calls made by a test's scripted boundary. */
export class ValidationCounter {
	#count = 0
	get count(): number {
		return this.#count
	}
	next(): number {
		this.#count += 1
		return this.#count
	}
}

/** Returns a callback that throws the supplied reason. */
export function createFailure(reason: unknown): () => never {
	return () => {
		throw reason
	}
}

/** Records validation snapshots while comparing the value with the repeat field. */
export function createRepeatValidator(seen: FormValues[]): FieldValidator {
	return (value, values) => {
		seen.push(values)
		return value === values.repeat ? true : 'Both entries must match'
	}
}

export function readList(value: FieldValue): readonly string[] {
	return isArray<string>(value) ? value : []
}

export function collectStrings(schema: FormSchema): readonly string[] {
	const found: string[] = []
	const pending: JSONValue[] = [serializeForm(schema)]

	while (pending.length > 0) {
		const node = pending.pop()

		if (isString(node)) {
			found.push(node)
			continue
		}
		if (isArray<JSONValue>(node)) {
			pending.push(...node)
			continue
		}
		if (!isRecord(node)) continue

		for (const [key, value] of Object.entries(node)) {
			found.push(key)
			if (value !== undefined) pending.push(value)
		}
	}

	return found
}

export function measureLongest(schema: FormSchema): number {
	return collectStrings(schema).reduce((longest, text) => Math.max(longest, text.length), 0)
}

export function countText(schema: FormSchema): number {
	return Iterator.from(schema.fields).reduce((total, field) => {
		const base = total + field.control.length + field.name.length
		return field.meta === undefined
			? base
			: Object.entries(field.meta).reduce(
					(sum, [key, value]) => sum + key.length + (isString(value) ? value.length : 0),
					base,
				)
	}, 0)
}

export function countLeaves(schema: FormSchema): number {
	return Iterator.from(schema.fields).reduce(
		(total, field) =>
			field.meta === undefined
				? total
				: Object.values(field.meta).reduce<number>(
						(sum, value) => sum + (isArray(value) ? value.length : 1),
						total,
					),
		0,
	)
}

export function refusalsOf(form: Form): readonly string[] {
	const outcomes = [
		attempt(() => form.fill('nickname', 'grace')),
		attempt(() => form.touch('nickname')),
		attempt(() => form.invalidate('nickname', 'Somebody already uses that name')),
		attempt(() => form.disable('nickname')),
		attempt(() => form.enable('nickname')),
		attempt(() => form.submit()),
		attempt(() => form.clear()),
	]

	return outcomes.map((outcome) => {
		if (outcome.success) return 'none'
		return isFormError(outcome.error) ? outcome.error.code : 'other'
	})
}

export async function receiveAbandonment(form: FormInterface): Promise<unknown> {
	try {
		await form.answer
		return undefined
	} catch (error: unknown) {
		return error
	}
}

export function createAccessorMeta(): { readonly icon: string } {
	return {
		get icon() {
			return 'mail'
		},
	}
}

export function createListValidator(calls: unknown[]): FieldValidator {
	return (value) => {
		calls.push(value)
		return 'List review'
	}
}

export function failSerialization(): string {
	return 'Never serialize me'
}

export function createFailureSchema(failure: Error): FormSchema {
	return {
		fields: [
			{
				control: 'text',
				name: 'email',
				get meta(): never {
					throw failure
				},
			},
		],
	}
}

export function validateAddress(value: FieldValue | undefined, values: FormValues): true | string {
	return values.subscribe === true && value === undefined ? 'Tell us where to write' : true
}

export function matchPassword(value: FieldValue | undefined, values: FormValues): true | string {
	return value === values.password ? true : 'Both passwords must match'
}

export function validateBusiness(value: FieldValue | undefined, values: FormValues): true | string {
	return values.account === 'business' && value === undefined ? 'A VAT number is required' : true
}

export function validateAddresses(value: FieldValue | undefined): true | string {
	return typeof value !== 'string' ||
		value
			.split(',')
			.map((entry) => entry.trim())
			.every((entry) => EMAIL_PATTERN.test(entry))
		? true
		: 'Every address must be valid'
}

export function validateViewName(value: FieldValue | undefined): true | string {
	return value === 'All' ? 'That name is taken.' : true
}

export const FORM_SCHEMA: FormSchema = {
	label: 'Sign up',
	groups: [{ name: 'account', label: 'Account' }],
	fields: [
		{
			control: 'text',
			name: 'email',
			label: 'Email',
			group: 'account',
			rule: { required: true, email: true },
		},
		{ control: 'confirm', name: 'terms', label: 'I accept the terms', rule: { required: true } },
		{
			control: 'checkbox',
			name: 'topics',
			label: 'Topics',
			default: ['releases'],
			choices: [
				{ value: 'releases', label: 'Releases' },
				{ value: 'events', label: 'Events' },
			],
		},
		{ control: 'text', name: 'nickname', label: 'Nickname', default: 'ada' },
		{ control: 'text', name: 'referral', label: 'Referral', disabled: true, default: 'friend' },
		{ control: 'text', name: 'token', label: 'Token', hidden: true, locked: true, default: 'abc' },
	],
}

export const BIRTH: readonly FieldError[] = [
	{ field: 'email', message: 'This field is required', rule: 'required' },
	{ field: 'terms', message: 'This field is required', rule: 'required' },
]

export const ANSWERED: FormValues = { email: 'ada@example.com', terms: true }

export const ENTRY_SCHEMA: FormSchema = {
	name: 'signup',
	label: 'Sign up',
	help: 'Every control the package models, in one schema.',
	groups: [
		{ name: 'account', label: 'Account' },
		{ name: 'profile', label: 'Profile', help: 'Tell people who you are.' },
	],
	fields: [
		{
			control: 'text',
			name: 'email',
			label: 'Email',
			group: 'account',
			placeholder: 'ada@example.com',
			rule: { required: true, email: true },
			meta: { column: 1, tags: ['contact'] },
		},
		{ control: 'editor', name: 'bio', label: 'Bio', group: 'profile', rule: { maximum: 240 } },
		{
			control: 'password',
			name: 'secret',
			label: 'Password',
			group: 'account',
			mask: '*',
			rule: {
				required: true,
				minimum: 8,
				custom: (value, values) => (value === values.repeat ? true : 'Both passwords must match'),
			},
		},
		{
			control: 'number',
			name: 'age',
			label: 'Age',
			group: 'profile',
			rule: { integer: true, minimum: 18, step: 1 },
		},
		{ control: 'date', name: 'born', label: 'Date of birth', rule: { maximum: '2008-01-01' } },
		{ control: 'time', name: 'reminder', label: 'Reminder', default: '09:00' },
		{ control: 'datetime', name: 'starts', label: 'Starts', default: '2026-01-01T09:00' },
		{ control: 'color', name: 'accent', label: 'Accent', default: '#336699' },
		{ control: 'confirm', name: 'terms', label: 'I accept the terms', rule: { required: true } },
		{
			control: 'select',
			name: 'payment',
			label: 'Payment',
			open: true,
			choices: [
				{ value: 'card', label: 'Card' },
				{ value: 'transfer', label: 'Transfer', help: 'Two working days.', disabled: true },
			],
		},
		{
			control: 'checkbox',
			name: 'topics',
			label: 'Topics',
			default: ['releases'],
			choices: [
				{ value: 'releases', label: 'Releases' },
				{ value: 'events', label: 'Events' },
			],
			rule: { maximum: 2 },
		},
		{
			control: 'file',
			name: 'avatar',
			label: 'Avatar',
			accept: ['image/png', '.jpg'],
			multiple: true,
			hidden: true,
			locked: true,
		},
	],
}

export const FACTORY_SCHEMA: FormSchema = {
	label: 'Sign up',
	fields: [
		{ control: 'text', name: 'email', label: 'Email', rule: { required: true, email: true } },
		{ control: 'confirm', name: 'terms', label: 'I accept the terms', rule: { required: true } },
	],
}

/** Names the two matrix surfaces modeled in `tests/fixtures/matrices/form.md`. */
export type FormMatrixSurface = 'core' | 'browser'

/** Names the lifecycle states of a `Form` including active submission preparation. */
export type CoreLifecycleState = FormStatus | 'pending'

/** Names every lifecycle door on `FormInterface`. */
export type CoreLifecycleEvent =
	| 'fill'
	| 'touch'
	| 'invalidate'
	| 'disable'
	| 'enable'
	| 'prepare'
	| 'accept'
	| 'abort'
	| 'submit'
	| 'clear'
	| 'destroy'

/** Names the synchronization states of a `FormBinding`. */
export type BindingLifecycleState = 'bound' | 'pressing' | 'deferred' | 'busy' | 'destroyed'

/** Names every DOM and API door on `FormBinding`. */
export type BindingLifecycleEvent =
	| 'input'
	| 'blur'
	| 'pointerdown'
	| 'release-commit'
	| 'release-prevented'
	| 'focusin'
	| 'submit'
	| 'reset'
	| 'refresh'
	| 'destroy'

/** Lists the surfaces declared by the form decision matrix. */
export const FORM_MATRIX_SURFACES: readonly FormMatrixSurface[] = Object.freeze(['core', 'browser'])

/** Lists every `Form` core lifecycle state in transition-model order. */
export const CORE_LIFECYCLE_STATES: readonly CoreLifecycleState[] = Object.freeze([
	...FORM_STATUSES,
	'pending',
])

/** Lists every `FormInterface` lifecycle door. */
export const CORE_LIFECYCLE_EVENTS: readonly CoreLifecycleEvent[] = Object.freeze([
	'fill',
	'touch',
	'invalidate',
	'disable',
	'enable',
	'prepare',
	'accept',
	'abort',
	'submit',
	'clear',
	'destroy',
])

/** Lists every `(valid, receipt)` guard assignment for the `core` transition check. */
export const CORE_LIFECYCLE_GUARDS: readonly MatrixSubject[] = Object.freeze(
	(['yes', 'no'] as const).flatMap((valid) =>
		(['absent', 'current', 'stale'] as const).map((receipt) =>
			Object.freeze({ surface: 'core', valid, receipt }),
		),
	),
)

/** Lists every `FormBinding` browser synchronization state. */
export const BINDING_LIFECYCLE_STATES: readonly BindingLifecycleState[] = Object.freeze([
	'bound',
	'pressing',
	'deferred',
	'busy',
	'destroyed',
])

/** Lists every `FormBinding` DOM and lifecycle door. */
export const BINDING_LIFECYCLE_EVENTS: readonly BindingLifecycleEvent[] = Object.freeze([
	'input',
	'blur',
	'pointerdown',
	'release-commit',
	'release-prevented',
	'focusin',
	'submit',
	'reset',
	'refresh',
	'destroy',
])

/** Lists every `(valid, defer)` guard assignment for the `browser` transition check. */
export const BINDING_LIFECYCLE_GUARDS: readonly MatrixSubject[] = Object.freeze(
	(['yes', 'no'] as const).flatMap((valid) =>
		(['yes', 'no'] as const).map((defer) => Object.freeze({ surface: 'browser', valid, defer })),
	),
)

/**
 * Lists every reachable `(from, event, valid, defer)` subject driven against real `FormBinding`
 * instances in the browser and verified against `scanMatrixIdle`.
 */
export const BROWSER_MATRIX_SUBJECTS: readonly MatrixSubject[] = Object.freeze(
	BINDING_LIFECYCLE_STATES.flatMap((from) =>
		BINDING_LIFECYCLE_EVENTS.flatMap((event) =>
			BINDING_LIFECYCLE_GUARDS.flatMap((guard) => {
				if ((from === 'pressing' || from === 'deferred') && guard.defer === 'no') return []
				return [Object.freeze({ ...guard, from, event })]
			}),
		),
	),
)

/** Lists every condition column of `tests/fixtures/matrices/presentation.md` with its values. */
export const PRESENTATION_AXES: Readonly<Record<string, readonly string[]>> = Object.freeze({
	pair: Object.freeze(['unchanged', 'added', 'removed', 'replaced', 'swapped']),
	control: Object.freeze(['stays', 'leaves', 'disabled', 'renamed']),
	field: Object.freeze(['valid', 'refused']),
	authored: Object.freeze(['bare', 'plain', 'loose']),
	element: Object.freeze(['plain', 'control', 'external']),
	destroy: Object.freeze(['never', 'before', 'undrained', 'after']),
})

/** Lists every subject of the presentation matrix, each driven against a real `FormBinding`. */
export const PRESENTATION_SUBJECTS: readonly MatrixSubject[] =
	buildMatrixSubjects(PRESENTATION_AXES)

/** Lists every condition column of `tests/fixtures/matrices/refusal.md` with its values. */
export const REFUSAL_AXES: Readonly<Record<string, readonly string[]>> = Object.freeze({
	ending: Object.freeze(['abort', 'accept', 'clear', 'abandon', 'destroy', 'prepare', 'direct']),
	focus: Object.freeze(['held', 'body', 'field', 'external']),
	answer: Object.freeze(['reachable', 'reveal', 'unreachable', 'absent']),
})

/** Lists every driven subject of `tests/fixtures/matrices/refusal.md`. */
export const REFUSAL_SUBJECTS: readonly MatrixSubject[] = Object.freeze([
	...(['held', 'body', 'field', 'external'] as const).flatMap((focus) =>
		(['reachable', 'reveal', 'unreachable', 'absent'] as const).map((answer) =>
			Object.freeze({ ending: 'abort', focus, answer }),
		),
	),
	...(['accept', 'clear', 'abandon', 'destroy', 'prepare', 'direct'] as const).map((ending) =>
		Object.freeze({ ending, focus: 'held', answer: 'reachable' }),
	),
])

/** Lists every condition column of `tests/fixtures/matrices/sentence.md` with its values. */
export const SENTENCE_AXES: Readonly<Record<string, readonly string[]>> = Object.freeze({
	source: Object.freeze(['message', 'messages', 'default']),
	failure: Object.freeze([
		'one-rule',
		'two-rules',
		'native',
		'native-group',
		'rule-and-native',
		'custom',
		'invalidate',
		'authored',
	]),
})

/** Lists every driven subject of `tests/fixtures/matrices/sentence.md`. */
export const SENTENCE_SUBJECTS: readonly MatrixSubject[] = buildMatrixSubjects(SENTENCE_AXES)

/** Lists every condition column of `tests/fixtures/matrices/projection.md` with its values. */
export const PROJECTION_AXES: Readonly<Record<string, readonly string[]>> = Object.freeze({
	control: Object.freeze([
		'text',
		'search',
		'email',
		'url',
		'tel',
		'password',
		'revealed-password',
		'number',
		'range',
		'date',
		'time',
		'datetime-local',
		'color',
		'textarea',
		'select-single',
		'select-multiple',
		'checkbox',
		'radio',
		'hidden',
		'file',
		'output',
		'button',
		'month',
		'week',
		'empty',
	]),
	population: Object.freeze(['one', 'group', 'duplicate', 'mixed', 'duplicate-choice', 'empty']),
	constraint: Object.freeze(['plain', 'required', 'bound', 'step', 'pattern', 'type', 'custom']),
	value: Object.freeze(['default', 'edited', 'emptied', 'bad', 'blank-option', 'blank-text']),
	enablement: Object.freeze([
		'enabled',
		'disabled-control',
		'disabled-fieldset',
		'first-legend',
		'inert-ancestor',
	]),
	association: Object.freeze(['descendant', 'external', 'nameless']),
	moment: Object.freeze([
		'at-read',
		'added-known',
		'removed',
		'attribute-changed',
		'options-added',
	]),
})

/** Builds one projection matrix subject by overlaying overrides on the default text control row. */
export function createProjectionSubject(
	overrides?: Readonly<Partial<Record<string, string>>>,
): MatrixSubject {
	return Object.freeze({
		control: 'text',
		population: 'one',
		constraint: 'plain',
		value: 'default',
		enablement: 'enabled',
		association: 'descendant',
		moment: 'at-read',
		...overrides,
	})
}

/** Lists every driven subject of `tests/fixtures/matrices/projection.md`. */
export const PROJECTION_SUBJECTS: readonly MatrixSubject[] = Object.freeze([
	// Refusals
	createProjectionSubject({ control: 'month' }),
	createProjectionSubject({ control: 'week' }),
	createProjectionSubject({ control: 'text', population: 'duplicate' }),
	createProjectionSubject({ control: 'checkbox', population: 'mixed' }),
	createProjectionSubject({ control: 'radio', population: 'duplicate-choice' }),
	createProjectionSubject({ control: 'empty', population: 'empty' }),
	createProjectionSubject({ control: 'text', constraint: 'required', association: 'nameless' }),
	createProjectionSubject({ control: 'number', constraint: 'bound', association: 'nameless' }),
	createProjectionSubject({ control: 'number', constraint: 'step', association: 'nameless' }),
	createProjectionSubject({ control: 'text', constraint: 'pattern', association: 'nameless' }),
	// Skipped controls
	createProjectionSubject({ control: 'output' }),
	createProjectionSubject({ control: 'button' }),
	createProjectionSubject({ control: 'text', association: 'nameless' }),
	// Mapping table
	createProjectionSubject({ control: 'text' }),
	createProjectionSubject({ control: 'search' }),
	createProjectionSubject({ control: 'email' }),
	createProjectionSubject({ control: 'url' }),
	createProjectionSubject({ control: 'tel' }),
	createProjectionSubject({ control: 'password' }),
	createProjectionSubject({ control: 'revealed-password' }),
	createProjectionSubject({ control: 'number' }),
	createProjectionSubject({ control: 'range' }),
	createProjectionSubject({ control: 'date' }),
	createProjectionSubject({ control: 'time' }),
	createProjectionSubject({ control: 'datetime-local' }),
	createProjectionSubject({ control: 'color' }),
	createProjectionSubject({ control: 'textarea' }),
	createProjectionSubject({ control: 'select-single' }),
	createProjectionSubject({ control: 'select-multiple' }),
	createProjectionSubject({ control: 'checkbox', population: 'one' }),
	createProjectionSubject({ control: 'checkbox', population: 'group' }),
	createProjectionSubject({ control: 'radio', population: 'group' }),
	createProjectionSubject({ control: 'hidden' }),
	createProjectionSubject({ control: 'file' }),
	// Constraints
	createProjectionSubject({ control: 'text', constraint: 'required' }),
	createProjectionSubject({ control: 'text', constraint: 'required', value: 'edited' }),
	createProjectionSubject({ control: 'radio', population: 'group', constraint: 'required' }),
	createProjectionSubject({ control: 'select-multiple', constraint: 'required' }),
	createProjectionSubject({ control: 'color', constraint: 'required' }),
	createProjectionSubject({ control: 'hidden', constraint: 'required' }),
	createProjectionSubject({ control: 'checkbox', population: 'one', constraint: 'required' }),
	createProjectionSubject({
		control: 'checkbox',
		population: 'one',
		constraint: 'required',
		value: 'edited',
	}),
	createProjectionSubject({ control: 'checkbox', population: 'group', constraint: 'required' }),
	createProjectionSubject({ control: 'file', constraint: 'required' }),
	createProjectionSubject({ control: 'number', constraint: 'bound' }),
	createProjectionSubject({ control: 'number', constraint: 'step' }),
	createProjectionSubject({ control: 'text', constraint: 'pattern' }),
	createProjectionSubject({ control: 'email', constraint: 'type' }),
	createProjectionSubject({ control: 'text', constraint: 'custom' }),
	// Value states
	createProjectionSubject({ control: 'text', value: 'edited' }),
	createProjectionSubject({ control: 'text', value: 'emptied' }),
	createProjectionSubject({ control: 'text', constraint: 'required', value: 'emptied' }),
	createProjectionSubject({ control: 'checkbox', population: 'group', value: 'emptied' }),
	createProjectionSubject({ control: 'select-multiple', value: 'emptied' }),
	createProjectionSubject({ control: 'number', value: 'bad' }),
	createProjectionSubject({ control: 'number', constraint: 'required', value: 'bad' }),
	createProjectionSubject({
		control: 'select-single',
		constraint: 'required',
		value: 'blank-option',
	}),
	createProjectionSubject({ control: 'textarea', constraint: 'required', value: 'blank-text' }),
	// Enablement
	createProjectionSubject({ control: 'text', enablement: 'disabled-control' }),
	createProjectionSubject({
		control: 'radio',
		population: 'group',
		constraint: 'required',
		enablement: 'disabled-fieldset',
	}),
	createProjectionSubject({ control: 'text', enablement: 'first-legend' }),
	createProjectionSubject({ control: 'text', enablement: 'inert-ancestor' }),
	// Association
	createProjectionSubject({ control: 'text', association: 'external' }),
	// Moment
	createProjectionSubject({ control: 'checkbox', population: 'group', moment: 'added-known' }),
	createProjectionSubject({ control: 'text', moment: 'removed' }),
	createProjectionSubject({
		control: 'revealed-password',
		constraint: 'required',
		value: 'edited',
		moment: 'attribute-changed',
	}),
	createProjectionSubject({
		control: 'select-single',
		constraint: 'required',
		value: 'blank-option',
		moment: 'options-added',
	}),
	createProjectionSubject({
		control: 'select-multiple',
		constraint: 'required',
		moment: 'options-added',
	}),
])

const CORE_SCENARIO_SCHEMA: FormSchema = Object.freeze({
	fields: Object.freeze([
		Object.freeze({
			control: 'text',
			name: 'email',
			rule: Object.freeze({ required: true, email: true }),
		}),
		Object.freeze({
			control: 'text',
			name: 'tag',
			rule: Object.freeze({ required: true }),
		}),
	]),
})

/** Owns one real `Form` instance and receipts for `StateScenario` transitions. */
export class CoreScenarioHarness {
	readonly #form: FormInterface
	readonly #foreign: FormSubmission
	#receipt: FormSubmission | undefined

	constructor() {
		this.#form = createForm(CORE_SCENARIO_SCHEMA)
		const peer = createForm({ fields: [{ control: 'text', name: 'email' }] })
		const prepared = peer.prepare()
		if (!prepared.success) {
			peer.destroy()
			throw new Error('Failed to create foreign receipt')
		}
		this.#foreign = prepared.value
		peer.destroy()
	}

	get form(): FormInterface {
		return this.#form
	}

	get receipt(): FormSubmission | undefined {
		return this.#receipt
	}

	get foreign(): FormSubmission {
		return this.#foreign
	}

	arrange(state: CoreLifecycleState): void {
		if (state === 'editing') return
		this.#form.fill({ email: 'ada@example.com', tag: 'ok' })
		if (state === 'pending') {
			const prepared = this.#form.prepare()
			if (!prepared.success) throw new Error('Expected valid form to prepare')
			this.#receipt = prepared.value
			return
		}
		if (state === 'settled') {
			const submitted = this.#form.submit()
			if (!submitted.success) throw new Error('Expected valid form to settle')
			return
		}
		this.#form.destroy()
	}

	prepareValid(): void {
		this.#form.fill({ email: 'ada@example.com', tag: 'ok' })
		const prepared = this.#form.prepare()
		if (prepared.success) this.#receipt = prepared.value
	}

	destroy(): void {
		this.#form.destroy()
	}
}

/** Creates a fresh {@link CoreScenarioHarness}. */
export function createCoreScenarioHarness(): CoreScenarioHarness {
	return new CoreScenarioHarness()
}

/** Reads the current {@link CoreLifecycleState} from a live {@link FormInterface}. */
export function readCoreLifecycleState(form: FormInterface): CoreLifecycleState {
	if (form.status !== 'editing') return form.status
	return form.pending === undefined ? 'editing' : 'pending'
}

/** Drives one real `Form` subject and returns its observed `MatrixCase`. */
export function driveCoreMatrixCase(subject: MatrixSubject): MatrixCase {
	const from = String(subject.from)
	const event = String(subject.event)
	const valid = subject.valid === 'yes'
	const receiptMode = String(subject.receipt)
	const harness = new CoreScenarioHarness()
	try {
		if (from === 'editing') {
			if (valid) harness.form.fill({ email: 'ada@example.com', tag: 'ok' })
		} else if (from === 'pending') {
			harness.arrange('pending')
			if (!valid) harness.form.fill('tag', undefined)
		} else if (from === 'settled') {
			harness.arrange('settled')
		} else {
			if (valid) harness.form.fill({ email: 'ada@example.com', tag: 'ok' })
			harness.form.destroy()
		}

		const submission =
			receiptMode === 'current'
				? (harness.receipt ?? harness.foreign)
				: receiptMode === 'stale'
					? harness.foreign
					: undefined

		const outcome = executeCoreMatrixEvent(
			harness,
			event,
			receiptMode === 'absent' ? undefined : submission,
			harness.foreign,
		)
		const observed = { to: readCoreLifecycleState(harness.form), outcome }
		return {
			label: `${from}/${event}/valid=${String(subject.valid)}/receipt=${receiptMode}`,
			subject,
			observed,
		}
	} finally {
		harness.destroy()
	}
}

function executeCoreMatrixEvent(
	harness: CoreScenarioHarness,
	event: string,
	invalidateReceipt: FormSubmission | undefined,
	fallbackReceipt: FormSubmission,
): string {
	const call = attempt(() => {
		switch (event) {
			case 'fill':
				harness.form.fill('tag', 'updated')
				return 'applied'
			case 'touch':
				harness.form.touch('email')
				return 'applied'
			case 'invalidate':
				return harness.form.invalidate('email', 'External refusal', invalidateReceipt)
					? 'applied'
					: 'rejected'
			case 'disable':
				harness.form.disable('tag')
				return 'applied'
			case 'enable':
				harness.form.enable('tag')
				return 'applied'
			case 'prepare':
				return harness.form.prepare().success ? 'prepared' : 'rejected'
			case 'accept':
				return harness.form.accept(invalidateReceipt ?? fallbackReceipt) ? 'accepted' : 'rejected'
			case 'abort':
				return harness.form.abort(invalidateReceipt ?? fallbackReceipt) ? 'aborted' : 'rejected'
			case 'submit':
				return harness.form.submit().success ? 'settled' : 'rejected'
			case 'clear':
				harness.form.clear()
				return 'reset'
			case 'destroy': {
				const before = harness.form.status
				harness.form.destroy()
				return before === 'editing' ? 'abandoned' : 'ignored'
			}
			default:
				throw new Error(`Unknown core event: ${event}`)
		}
	})
	if (call.success) return call.value
	if (isFormError(call.error)) return 'refused'
	throw call.error
}

/** Drives every `(from, event, valid, receipt)` combination against real `Form` instances. */
export function collectCoreMatrixCases(): readonly MatrixCase[] {
	const raw = CORE_LIFECYCLE_STATES.flatMap((from) =>
		CORE_LIFECYCLE_EVENTS.flatMap((event) =>
			CORE_LIFECYCLE_GUARDS.map((guard) => driveCoreMatrixCase({ ...guard, from, event })),
		),
	)
	return raw
}

/** Builds typed `StateScenario` transitions covering `Form` lifecycle paths. */
export function buildCoreStateScenarios(): ReadonlyArray<
	StateScenario<CoreLifecycleState, CoreLifecycleEvent, CoreScenarioHarness>
> {
	return [
		{
			transition: {
				name: 'editing prepares into pending when valid',
				from: 'editing',
				event: 'prepare',
				to: 'pending',
			},
			arrange: (harness) => harness.form.fill({ email: 'ada@example.com', tag: 'ok' }),
			act: (harness) => {
				expectPrepared(harness.form.prepare())
			},
			assert: (harness, to) => {
				if (readCoreLifecycleState(harness.form) !== to) {
					throw new Error('Expected form to enter pending')
				}
			},
		},
		{
			transition: {
				name: 'editing refuses prepare when invalid and stays editing',
				from: 'editing',
				event: 'prepare',
				to: 'editing',
			},
			arrange: () => undefined,
			act: (harness) => {
				if (harness.form.prepare().success) throw new Error('Expected invalid prepare to fail')
			},
			assert: (harness, to) => {
				if (readCoreLifecycleState(harness.form) !== to || !harness.form.touched.has('email')) {
					throw new Error('Expected failed prepare to touch email and stay editing')
				}
			},
		},
		{
			transition: {
				name: 'pending accepts current receipt back into editing and updates baseline',
				from: 'pending',
				event: 'accept',
				to: 'editing',
			},
			arrange: (harness) => harness.arrange('pending'),
			act: (harness) => {
				const receipt = harness.receipt
				if (receipt === undefined || !harness.form.accept(receipt)) {
					throw new Error('Expected current receipt to accept')
				}
			},
			assert: (harness, to) => {
				if (readCoreLifecycleState(harness.form) !== to || harness.form.dirty) {
					throw new Error('Expected accept to return to editing with clean dirty state')
				}
			},
		},
		{
			transition: {
				name: 'pending aborts current receipt back into editing',
				from: 'pending',
				event: 'abort',
				to: 'editing',
			},
			arrange: (harness) => harness.arrange('pending'),
			act: (harness) => {
				const receipt = harness.receipt
				if (receipt === undefined || !harness.form.abort(receipt)) {
					throw new Error('Expected current receipt to abort')
				}
			},
			assert: (harness, to) => {
				if (readCoreLifecycleState(harness.form) !== to || !harness.receipt?.signal.aborted) {
					throw new Error('Expected abort to return to editing and abort signal')
				}
			},
		},
		{
			transition: {
				name: 'pending clear aborts receipt and returns to editing',
				from: 'pending',
				event: 'clear',
				to: 'editing',
			},
			arrange: (harness) => harness.arrange('pending'),
			act: (harness) => harness.form.clear(),
			assert: (harness, to) => {
				if (readCoreLifecycleState(harness.form) !== to || harness.form.dirty) {
					throw new Error('Expected clear to abort receipt and restore baseline')
				}
			},
		},
		{
			transition: {
				name: 'editing submits valid answers into terminal settled',
				from: 'editing',
				event: 'submit',
				to: 'settled',
			},
			arrange: (harness) => harness.form.fill({ email: 'ada@example.com', tag: 'ok' }),
			act: (harness) => {
				if (!harness.form.submit().success) throw new Error('Expected valid submit to settle')
			},
			assert: (harness, to) => {
				if (readCoreLifecycleState(harness.form) !== to) {
					throw new Error('Expected form to be settled')
				}
			},
		},
		{
			transition: {
				name: 'pending destroys into terminal abandoned',
				from: 'pending',
				event: 'destroy',
				to: 'abandoned',
			},
			arrange: (harness) => harness.arrange('pending'),
			act: (harness) => harness.form.destroy(),
			assert: (harness, to) => {
				if (readCoreLifecycleState(harness.form) !== to || !harness.receipt?.signal.aborted) {
					throw new Error('Expected destroy to abandon form and abort receipt')
				}
			},
		},
		{
			transition: {
				name: 'settled stays settled on repeated destroy',
				from: 'settled',
				event: 'destroy',
				to: 'settled',
			},
			arrange: (harness) => harness.arrange('settled'),
			act: (harness) => harness.form.destroy(),
			assert: (harness, to) => {
				if (readCoreLifecycleState(harness.form) !== to) {
					throw new Error('Expected settled to remain terminal')
				}
			},
		},
	]
}

function expectPrepared(result: { readonly success: boolean }): void {
	if (!result.success) throw new Error('Expected preparation to succeed')
}
