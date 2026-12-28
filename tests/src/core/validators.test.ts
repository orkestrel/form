import { attempt, STRING_LIMIT } from '@orkestrel/contract'
import type { FormSchema } from '@src/core'
import {
	isFieldChoice,
	isFieldControl,
	isFieldError,
	isFieldRule,
	isFieldValue,
	isFormField,
	isFormGroup,
	isFormSchema,
	isFormStatus,
	isFormValues,
	matchesField,
	RULE_MESSAGES,
} from '@src/core'
import { parseForm } from '@src/core'
import { createHostileValues } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'

describe('structural guards', () => {
	it('narrows every public structural value', () => {
		expect(isFieldControl('checkbox')).toBe(true)
		expect(isFieldControl('radio')).toBe(false)
		expect(isFormStatus('settled')).toBe(true)
		expect(isFormStatus('pending')).toBe(false)
		expect(isFieldValue('answer')).toBe(true)
		expect(isFieldValue(4)).toBe(true)
		expect(isFieldValue(false)).toBe(true)
		expect(isFieldValue(['one', 'two'])).toBe(true)
		expect(isFieldValue(Number.NaN)).toBe(false)
		expect(isFieldValue([1])).toBe(false)
		expect(isFieldChoice({ value: 'one', label: 'One', disabled: false })).toBe(true)
		expect(isFieldRule({ required: true, minimum: 1, custom: () => true })).toBe(true)
		expect(isFormGroup({ name: 'account', label: 'Account' })).toBe(true)
		expect(isFormSchema({ fields: [{ control: 'text', name: 'name' }] })).toBe(true)
		expect(isFormSchema({ fields: [] })).toBe(false)
		expect(isFormValues({ name: 'Ada', active: true, choices: ['one'] })).toBe(true)
		expect(isFieldError({ field: 'name', message: 'Required', rule: 'required' })).toBe(true)
	})

	it('accepts every rule RULE_MESSAGES names and nothing else', () => {
		for (const rule of Object.keys(RULE_MESSAGES)) {
			expect(isFieldError({ field: 'name', message: 'Failed', rule })).toBe(true)
		}

		expect(isFieldError({ field: 'name', message: 'Failed', rule: 'custom' })).toBe(false)
		expect(isFieldError({ field: 'name', message: 'Failed', rule: 'toString' })).toBe(false)
		expect(isFieldError({ field: 'name', message: 'Failed', rule: 0 })).toBe(false)
	})

	it('checks every field control own members', () => {
		const meta = { renderer: { tone: 'quiet' } }
		const fields: readonly unknown[] = [
			{ control: 'text', name: 'text', default: '', placeholder: 'Answer', meta },
			{ control: 'editor', name: 'editor', default: 'Copy', placeholder: 'Answer', meta },
			{ control: 'password', name: 'password', mask: '*', meta },
			{ control: 'number', name: 'number', default: 2, placeholder: '0', meta },
			{ control: 'date', name: 'date', default: '2026-08-15', meta },
			{ control: 'time', name: 'time', default: '09:30', meta },
			{ control: 'datetime', name: 'datetime', default: '2026-08-15T09:30', meta },
			{ control: 'color', name: 'color', default: '#336699', meta },
			{ control: 'confirm', name: 'confirm', default: false, meta },
			{
				control: 'select',
				name: 'select',
				choices: [{ value: 'one', label: 'One' }],
				default: 'one',
				open: true,
				meta,
			},
			{
				control: 'checkbox',
				name: 'checkbox',
				choices: [{ value: 'one', label: 'One' }],
				default: ['one'],
				meta,
			},
			{ control: 'file', name: 'file', accept: ['image/png'], multiple: true, meta },
		]

		expect(fields.every((field) => isFormField(field))).toBe(true)
		expect(isFormField({ control: 'select', name: 'select' })).toBe(false)
		expect(isFormField({ control: 'file', name: 'file', default: [] })).toBe(false)
		expect(
			isFormField({ control: 'number', name: 'number', default: Number.POSITIVE_INFINITY }),
		).toBe(false)
	})

	it('rejects unknown keys at every fixed record level', () => {
		expect(isFieldChoice({ value: 'one', label: 'One', extra: true })).toBe(false)
		expect(isFieldChoice({ value: 'one', label: 'One', meta: {} })).toBe(false)
		expect(isFieldRule({ required: true, extra: true })).toBe(false)
		expect(isFieldRule({ required: undefined })).toBe(false)
		expect(isFormField({ control: 'text', name: 'name', extra: true })).toBe(false)
		expect(isFormField({ control: 'text', name: 'name', label: undefined })).toBe(false)
		expect(isFormField({ control: 'text', name: 'name', meta: [] })).toBe(false)
		expect(isFormField({ control: 'text', name: 'name', meta: { invalid: Number.NaN } })).toBe(
			false,
		)
		expect(isFormField({ control: 'password', name: 'secret', default: 'written' })).toBe(false)
		expect(isFormGroup({ name: 'account', label: 'Account', extra: true })).toBe(false)
		expect(isFormGroup({ name: 'account', label: 'Account', meta: {} })).toBe(false)
		expect(isFormSchema({ fields: [{ control: 'text', name: 'name' }], extra: true })).toBe(false)
		expect(isFieldError({ field: 'name', message: 'Required', extra: true })).toBe(false)
	})

	it('refuses explicitly undefined optional field members', () => {
		expect(isFormField({ control: 'text', name: 'name', meta: undefined })).toBe(false)
		expect(isFormField({ control: 'text', name: 'name', help: undefined })).toBe(false)
	})

	it('accepts a string message including an empty string on any field', () => {
		expect(
			isFormField({ control: 'text', name: 'vessel', message: 'Enter the name of the vessel.' }),
		).toBe(true)
		expect(isFormField({ control: 'text', name: 'vessel', message: '' })).toBe(true)
		expect(
			isFormField({
				control: 'list',
				name: 'to',
				message: 'Enter valid email addresses.',
			}),
		).toBe(true)
	})

	it('refuses a non-string or explicitly undefined message on a field', () => {
		expect(isFormField({ control: 'text', name: 'vessel', message: 42 })).toBe(false)
		expect(isFormField({ control: 'text', name: 'vessel', message: null })).toBe(false)
		expect(isFormField({ control: 'text', name: 'vessel', message: undefined })).toBe(false)
	})

	it('keeps value guards budget-free while control matching enforces the string ceiling', () => {
		const value = 'x'.repeat(STRING_LIMIT + 1)

		expect(isFieldValue(value)).toBe(true)
		expect(isFormValues({ answer: value })).toBe(true)
		expect(matchesField({ control: 'text', name: 'answer' }, value)).toBe(false)
	})

	it('refuses every hostile corpus member without throwing', () => {
		for (const [index, value] of createHostileValues().entries()) {
			const fieldAccepted = attempt(() => isFormField(value))
			expect(fieldAccepted.success, `field guard hostile value ${index}`).toBe(true)
			expect(
				fieldAccepted.success ? fieldAccepted.value : undefined,
				`field guard hostile value ${index}`,
			).toBe(false)
			const schemaAccepted = attempt(() => isFormSchema(value))
			expect(schemaAccepted.success, `schema guard hostile value ${index}`).toBe(true)
			expect(
				schemaAccepted.success ? schemaAccepted.value : undefined,
				`schema guard hostile value ${index}`,
			).toBe(false)
		}
	})

	it('accepts a valid null-prototype schema', () => {
		const schema = Object.assign(Object.create(null), {
			fields: [{ control: 'text', name: 'name' }],
		})

		expect(isFormSchema(schema)).toBe(true)
	})

	it('contains a throwing field-choice property read', () => {
		const hostile = new Proxy(
			{ value: 'one', label: 'One' },
			{
				get: () => {
					throw new Error('hostile choice')
				},
			},
		)

		expect(() => isFieldChoice(hostile)).not.toThrow()
		expect(isFieldChoice(hostile)).toBe(false)
	})
})

describe('guard and parser soundness', () => {
	it('parses generated valid schemas into values that re-guard', () => {
		const schemas: readonly FormSchema[] = [
			{ fields: [{ control: 'text', name: 'name' }] },
			{
				name: 'profile',
				groups: [{ name: 'identity', label: 'Identity' }],
				fields: [
					{ control: 'text', name: 'name', group: 'identity', default: 'Ada' },
					{ control: 'number', name: 'age', default: 36, rule: { minimum: 0 } },
				],
			},
			{
				fields: [
					{
						control: 'select',
						name: 'choice',
						choices: [{ value: 'one', label: 'One' }],
						default: 'one',
					},
					{
						control: 'checkbox',
						name: 'checks',
						choices: [{ value: 'one', label: 'One' }],
						default: ['one'],
					},
				],
			},
		]

		for (const schema of schemas) {
			const parsed = parseForm(schema)
			expect(parsed).toBeDefined()
			expect(isFormSchema(parsed)).toBe(true)
		}
	})

	it('never refuses guard-valid input without audit findings', () => {
		const inputs: readonly unknown[] = [
			{ fields: [{ control: 'confirm', name: 'ready', default: true }] },
			{
				fields: [
					{ control: 'date', name: 'date', rule: { minimum: '2026-01-01' } },
					{ control: 'file', name: 'files', accept: ['.txt'], multiple: true },
				],
			},
		]

		for (const input of inputs) {
			expect(isFormSchema(input)).toBe(true)
			expect(parseForm(input)).toBeDefined()
		}
	})
})
