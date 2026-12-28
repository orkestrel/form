import {
	collectFormControls,
	createFormBinding,
	FormBindingError,
	isFormBindingError,
	matchesFormControls,
	matchesNativeNumber,
	readControlLabel,
	readFieldsetLabel,
	readForm,
	readFormControls,
	readFormField,
	readFormInput,
	readLabelText,
	readNativeMessages,
} from '@src/browser'
import { auditSchema, createForm, evaluateField, matchesField } from '@src/core'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { captureError, createRecorder, requireValue } from '@orkestrel/test'
import {
	createMarkupForm,
	createNativeFormFixture,
	editNativeAnswer,
	NATIVE_CONTROL_CASES,
	readNativeInput,
	readNativeState,
} from '../../setupBrowser.js'

describe('native readers', () => {
	it('matches numeric text only when its parsed number equals the answer', () => {
		const input = document.createElement('input')
		input.type = 'number'
		input.value = '1.50'
		expect(matchesNativeNumber(input, 1.5)).toBe(true)
		expect(matchesNativeNumber(input, 1.25)).toBe(false)
		expect(matchesNativeNumber(input, '1.50')).toBe(false)
		expect(matchesNativeNumber(input, undefined)).toBe(false)
		input.value = '1e0'
		expect(matchesNativeNumber(input, 1)).toBe(true)
		input.value = '-0'
		expect(matchesNativeNumber(input, 0)).toBe(true)
		input.value = ''
		expect(matchesNativeNumber(input, 0)).toBe(false)
		expect(matchesNativeNumber(input, Number.NaN)).toBe(false)
		const range = document.createElement('input')
		range.type = 'range'
		range.value = '40'
		expect(matchesNativeNumber(range, 40)).toBe(true)
		expect(matchesNativeNumber(range, 140)).toBe(false)
		const text = document.createElement('input')
		text.value = '1.50'
		expect(matchesNativeNumber(text, 1.5)).toBe(false)
		const date = document.createElement('input')
		date.type = 'date'
		date.value = '1970-01-02'
		expect(date.valueAsNumber).toBe(86_400_000)
		expect(matchesNativeNumber(date, date.valueAsNumber)).toBe(false)
		const time = document.createElement('input')
		time.type = 'time'
		time.value = '01:00'
		expect(time.valueAsNumber).toBe(3_600_000)
		expect(matchesNativeNumber(time, time.valueAsNumber)).toBe(false)
	})

	it('matches native failures by rule and field while retaining independent native errors', () => {
		const input = document.createElement('input')
		input.name = 'answer'
		input.required = true
		expect(readNativeMessages(input, [])).not.toEqual([])
		expect(
			readNativeMessages(input, [{ field: 'other', rule: 'required', message: 'Required' }]),
		).not.toEqual([])
		expect(
			readNativeMessages(input, [{ field: 'answer', rule: 'required', message: 'Required' }]),
		).toEqual([])
		input.type = 'number'
		input.min = '5'
		input.max = '10'
		input.step = '2'
		input.value = '2'
		expect(
			readNativeMessages(input, [{ field: 'answer', rule: 'minimum', message: 'Minimum' }]),
		).not.toEqual([])
		expect(
			readNativeMessages(input, [
				{ field: 'answer', rule: 'minimum', message: 'Minimum' },
				{ field: 'answer', rule: 'step', message: 'Step' },
			]),
		).toEqual([])
		input.value = '11'
		expect(
			readNativeMessages(input, [{ field: 'answer', rule: 'maximum', message: 'Maximum' }]),
		).toEqual([])
		input.type = 'text'
		input.pattern = '[A-Z]+'
		input.value = 'lowercase'
		expect(
			readNativeMessages(input, [{ field: 'answer', rule: 'pattern', message: 'Pattern' }]),
		).toEqual([])
		input.removeAttribute('pattern')
		input.type = 'email'
		expect(
			readNativeMessages(input, [{ field: 'answer', rule: 'url', message: 'URL' }]),
		).not.toEqual([])
		expect(
			readNativeMessages(input, [{ field: 'answer', rule: 'email', message: 'Email' }]),
		).toEqual([])
		input.type = 'url'
		expect(readNativeMessages(input, [{ field: 'answer', rule: 'url', message: 'URL' }])).toEqual(
			[],
		)
		input.setCustomValidity('Authored refusal')
		expect(
			readNativeMessages(input, [{ field: 'answer', rule: 'url', message: 'URL' }]),
		).not.toEqual([])
	})

	it('returns the field sentence one time for native constraints and bad input beside authored custom validity', async () => {
		const fixture = createMarkupForm(
			'<form><input name="count" type="number" min="5" step="2"><input name="age" type="number" min="5"></form>',
		)
		try {
			const count = readNativeInput(fixture.host, 'count')
			count.value = '2'
			expect(count.validity.rangeUnderflow).toBe(true)
			expect(count.validity.stepMismatch).toBe(true)
			expect(readNativeMessages(count, [], 'Enter an even number from 5 up.')).toStrictEqual([
				'Enter an even number from 5 up.',
			])
			const fieldErrors = evaluateField(
				{
					control: 'number',
					name: 'count',
					message: 'Enter an even number from 5 up.',
					rule: { minimum: 5, step: 2 },
				},
				2,
				{},
			)
			expect(fieldErrors).toStrictEqual([
				{ field: 'count', message: 'Enter an even number from 5 up.', rule: 'minimum' },
			])
			expect(
				readNativeMessages(count, fieldErrors, 'Enter an even number from 5 up.'),
			).toStrictEqual([])
			expect(
				readNativeMessages(
					count,
					[{ field: 'count', message: 'Custom refusal.' }],
					'Enter an even number from 5 up.',
				),
			).toStrictEqual(['Enter an even number from 5 up.'])

			count.setCustomValidity('Authored refusal')
			expect(readNativeMessages(count, [], 'Enter an even number from 5 up.')).toStrictEqual([
				'Authored refusal',
				'Enter an even number from 5 up.',
			])

			count.value = '7'
			expect(count.validity.rangeUnderflow).toBe(false)
			expect(count.validity.stepMismatch).toBe(false)
			expect(readNativeMessages(count, [], 'Enter an even number from 5 up.')).toStrictEqual([
				'Authored refusal',
			])

			const age = readNativeInput(fixture.host, 'age')
			await userEvent.click(age)
			await userEvent.keyboard('-')
			expect(age.validity.badInput).toBe(true)
			expect(readNativeMessages(age, [], 'Enter a whole number.')).toStrictEqual([
				'Enter a whole number.',
			])
		} finally {
			fixture.destroy()
		}
	})

	it('falls back from an empty message in readNativeMessages to platform and constraint copy', () => {
		const input = document.createElement('input')
		input.name = 'count'
		input.type = 'number'
		input.min = '5'
		input.step = '2'
		input.value = '2'

		expect(readNativeMessages(input, [], '')).toStrictEqual([
			'Must be at least 5',
			'Use a permitted value for this step',
		])
	})

	it('admits only password and text inputs for a password field', () => {
		const input = document.createElement('input')
		expect(matchesFormControls({ name: 'secret', control: 'password' }, [input])).toBe(true)
		input.type = 'password'
		expect(matchesFormControls({ name: 'secret', control: 'password' }, [input])).toBe(true)
		input.type = 'email'
		expect(matchesFormControls({ name: 'secret', control: 'password' }, [input])).toBe(false)
	})

	it.each(NATIVE_CONTROL_CASES)('projects and reads $label', ({ field, markup, value, edited }) => {
		const fixture = createNativeFormFixture({ fields: [field] }, `<form>${markup}</form>`, {
			answer: value,
		})
		try {
			fixture.binding.read()
			expect(fixture.document.values.answer).toEqual(value)
			editNativeAnswer(
				fixture.host,
				'answer',
				typeof edited === 'number'
					? String(edited)
					: typeof edited === 'boolean' || typeof edited === 'string'
						? edited
						: '',
			)
			expect(fixture.document.values.answer).toEqual(edited)
			fixture.document.fill('answer', value)
			fixture.binding.read()
			expect(fixture.document.values.answer).toEqual(value)
		} finally {
			fixture.destroy()
		}
	})

	it('admits radio, checkbox and multiple-select groups including an empty list', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{
						name: 'radio',
						control: 'select',
						choices: [
							{ value: 'a', label: 'A' },
							{ value: 'b', label: 'B' },
						],
					},
					{
						name: 'boxes',
						control: 'checkbox',
						choices: [
							{ value: 'a', label: 'A' },
							{ value: 'b', label: 'B' },
						],
						rule: { required: true },
					},
					{
						name: 'multiple',
						control: 'checkbox',
						choices: [
							{ value: 'a', label: 'A' },
							{ value: 'b', label: 'B' },
						],
					},
				],
			},
			'<form><input type="radio" name="radio" value="a"><input type="radio" name="radio" value="b"><input type="checkbox" name="boxes" value="a"><input type="checkbox" name="boxes" value="b"><select multiple name="multiple"><option>a</option><option>b</option></select></form>',
			{ radio: 'b', boxes: ['a'], multiple: ['b'] },
		)
		try {
			expect(fixture.element.querySelector<HTMLInputElement>('input[value="b"]')?.checked).toBe(
				true,
			)
			fixture.binding.read()
			expect(fixture.document.values).toEqual({ radio: 'b', boxes: ['a'], multiple: ['b'] })
			editNativeAnswer(fixture.host, 'boxes', false)
			expect(fixture.document.values.boxes).toEqual([])
			expect(fixture.document.valid).toBe(true)
			const select = requireValue(fixture.element.querySelector('select'))
			select.selectedIndex = -1
			select.dispatchEvent(new Event('change', { bubbles: true }))
			expect(fixture.document.values.multiple).toEqual([])
		} finally {
			fixture.destroy()
		}
	})

	it('refuses incompatible native values and ambiguous duplicate shapes', () => {
		const input = document.createElement('input')
		input.type = 'checkbox'
		expect(matchesFormControls({ control: 'text', name: 'answer' }, [input])).toBe(false)
		expect(() => readFormControls({ control: 'text', name: 'answer' }, [input])).toThrow(
			FormBindingError,
		)
		input.type = 'text'
		expect(matchesFormControls({ control: 'text', name: 'answer' }, [input, input])).toBe(false)
		expect(readFormControls({ control: 'text', name: 'answer' }, [])).toBeUndefined()
		const select = document.createElement('select')
		select.innerHTML = '<option selected>unknown</option>'
		expect(() =>
			readFormControls({ control: 'select', name: 'answer', choices: [] }, [select]),
		).toThrow(FormBindingError)
	})

	it('reads filenames while keeping bytes native and clears a mismatched selection', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'files', control: 'file', multiple: true }] },
			'<form><input type="file" multiple name="files"></form>',
		)
		try {
			const input = readNativeInput(fixture.host, 'files')
			const transfer = new DataTransfer()
			transfer.items.add(new File(['first bytes'], 'first.txt'))
			transfer.items.add(new File(['second bytes'], 'second.txt'))
			input.files = transfer.files
			input.dispatchEvent(new Event('change', { bubbles: true }))
			expect(fixture.document.values.files).toEqual(['first.txt', 'second.txt'])
			expect(input.files?.length).toBe(2)
			fixture.document.fill('files', ['saved.txt'])
			expect(input.files?.length).toBe(0)
			expect(fixture.document.values.files).toEqual(['saved.txt'])
			fixture.binding.refresh()
			expect(input.files?.length).toBe(0)
		} finally {
			fixture.destroy()
		}
	})
})

describe('markup projection helpers', () => {
	it('reads element label text with nested controls removed and whitespace collapsed', () => {
		const fixture = createMarkupForm(
			'<form><label id="wrapped">  Country \n <select name="country"><option value="lv">Latvia</option></select></label><label id="editor">Note <textarea name="note">Body</textarea></label><fieldset><legend id="legend">Topics <input type="checkbox" name="all"></legend></fieldset><span id="blank">   \t  </span></form>',
		)
		try {
			expect(readLabelText(requireValue(fixture.element.querySelector('#wrapped')))).toBe('Country')
			expect(readLabelText(requireValue(fixture.element.querySelector('#editor')))).toBe('Note')
			expect(readLabelText(requireValue(fixture.element.querySelector('#legend')))).toBe('Topics')
			expect(readLabelText(requireValue(fixture.element.querySelector('#blank')))).toBeUndefined()
		} finally {
			fixture.destroy()
		}
	})

	it('reads control labels from labels, aria-labelledby, and aria-label while stripping nested control text', () => {
		const fixture = createMarkupForm(
			'<form><label for="email-id">Work <em>email</em></label><input id="email-id" name="email"><label>Country <select name="country"><option value="lv">Latvia</option><option value="ee">Estonia</option></select></label><label>Note <textarea name="note">Default text</textarea></label><span id="part-a">Primary</span><span id="part-b">phone</span><input name="phone" aria-labelledby="part-a part-b"><input name="search" aria-label="  Search orders  "><input name="plain"></form>',
		)
		try {
			const email = readNativeInput(fixture.host, 'email')
			const country = requireValue(fixture.element.querySelector('select'))
			const note = requireValue(fixture.element.querySelector('textarea'))
			const phone = readNativeInput(fixture.host, 'phone')
			const search = readNativeInput(fixture.host, 'search')
			const plain = readNativeInput(fixture.host, 'plain')
			expect(country.labels?.[0]?.textContent).toContain('Latvia')
			expect(readControlLabel(email)).toBe('Work email')
			expect(readControlLabel(country)).toBe('Country')
			expect(readControlLabel(note)).toBe('Note')
			expect(readControlLabel(phone)).toBe('Primary phone')
			expect(readControlLabel(search)).toBe('Search orders')
			expect(readControlLabel(plain)).toBeUndefined()
		} finally {
			fixture.destroy()
		}
	})

	it('reads the first legend of the nearest shared fieldset and returns undefined otherwise', () => {
		const fixture = createMarkupForm(
			'<form><fieldset><legend>Outer</legend><fieldset><legend>Topics <input name="toggle" type="checkbox"></legend><input type="checkbox" name="topics" value="a"><input type="checkbox" name="topics" value="b"></fieldset></fieldset><fieldset><input type="checkbox" name="unlabelled" value="x"><input type="checkbox" name="unlabelled" value="y"></fieldset><input type="checkbox" name="split" value="1"><fieldset><legend>Partial</legend><input type="checkbox" name="split" value="2"></fieldset></form>',
		)
		try {
			const topics = Array.from(
				fixture.element.querySelectorAll<HTMLInputElement>('input[name="topics"]'),
			)
			const unlabelled = Array.from(
				fixture.element.querySelectorAll<HTMLInputElement>('input[name="unlabelled"]'),
			)
			const split = Array.from(
				fixture.element.querySelectorAll<HTMLInputElement>('input[name="split"]'),
			)
			expect(readFieldsetLabel(topics)).toBe('Topics')
			expect(readFieldsetLabel(unlabelled)).toBeUndefined()
			expect(readFieldsetLabel(split)).toBeUndefined()
			expect(readFieldsetLabel([])).toBeUndefined()
		} finally {
			fixture.destroy()
		}
	})

	it('collects named controls in element.elements order including external form attributes and skips non-answers', () => {
		const fixture = createMarkupForm(
			'<input name="before" form="target" value="1"><form id="target"><input name="inside" value="2"><input type="text" value="presenter"><output name="sum">3</output><button type="submit" name="go">Go</button><input type="reset" name="clear"><input type="button" name="noop"></form><input name="after" form="target" value="3">',
		)
		try {
			const groups = collectFormControls(fixture.element)
			expect([...groups.keys()]).toStrictEqual(['before', 'inside', 'after'])
			expect(readForm(fixture.element).schema.fields.map((field) => field.name)).toStrictEqual([
				'before',
				'inside',
				'after',
			])
		} finally {
			fixture.destroy()
		}
	})

	it('refuses nameless constrained controls and forms with no named controls', () => {
		const constrained = createMarkupForm(
			'<form><input name="ok" value="a"><input id="orphan" required></form>',
		)
		const empty = createMarkupForm(
			'<form><button type="submit">Go</button><output>1</output></form>',
		)
		try {
			const before = constrained.host.innerHTML
			const first = captureError(() => collectFormControls(constrained.element))
			const second = captureError(() => collectFormControls(empty.element))
			expect(isFormBindingError(first) && first.code === 'CONTROL').toBe(true)
			expect(first instanceof Error ? first.message : '').toContain('#orphan')
			expect(constrained.host.innerHTML).toBe(before)
			expect(isFormBindingError(second) && second.code === 'CONTROL').toBe(true)
		} finally {
			constrained.destroy()
			empty.destroy()
		}
	})

	it('maps every input type, repeats required only where specified, and refuses month and week', () => {
		const fixture = createMarkupForm(
			'<form><input type="text" name="t" value="Ada" placeholder="Name" required pattern="[A-Z]+" minlength="2" maxlength="10"><input type="email" name="e" required><input type="password" name="p" value="secret" required><input type="text" name="rp" autocomplete="section-login current-password" value="shown" required><input type="text" name="np" autocomplete="new-password"><input type="number" name="n" value="5" min="1" max="10" step="2" required placeholder="Qty"><input type="range" name="r" value="20" required><input type="date" name="d" value="2026-08-15" min="2026-01-01" required><input type="time" name="tm" value="09:30" required><input type="datetime-local" name="dt" value="2026-08-15T09:30" required><input type="color" name="c" value="#336699" required><input type="checkbox" name="ok" checked required><input type="hidden" name="h" value="tok" required><input type="file" name="f" multiple accept="image/png, .jpg" required><input type="month" name="m"><input type="week" name="w"></form>',
		)
		try {
			expect(readFormInput('t', readNativeInput(fixture.host, 't'))).toStrictEqual({
				control: 'text',
				name: 't',
				placeholder: 'Name',
				rule: { required: true },
			})
			expect(readFormInput('e', readNativeInput(fixture.host, 'e'))).toStrictEqual({
				control: 'text',
				name: 'e',
				rule: { required: true },
			})
			expect(readFormInput('p', readNativeInput(fixture.host, 'p'))).toStrictEqual({
				control: 'password',
				name: 'p',
				rule: { required: true },
			})
			expect(readFormInput('rp', readNativeInput(fixture.host, 'rp'))).toStrictEqual({
				control: 'password',
				name: 'rp',
				rule: { required: true },
			})
			expect(readFormInput('np', readNativeInput(fixture.host, 'np'))).toStrictEqual({
				control: 'password',
				name: 'np',
			})
			expect(readFormInput('n', readNativeInput(fixture.host, 'n'))).toStrictEqual({
				control: 'number',
				name: 'n',
				placeholder: 'Qty',
				rule: { required: true },
			})
			expect(readFormInput('r', readNativeInput(fixture.host, 'r'))).toStrictEqual({
				control: 'number',
				name: 'r',
				rule: { required: true },
			})
			expect(readFormInput('d', readNativeInput(fixture.host, 'd'))).toStrictEqual({
				control: 'date',
				name: 'd',
				rule: { required: true },
			})
			expect(readFormInput('tm', readNativeInput(fixture.host, 'tm'))).toStrictEqual({
				control: 'time',
				name: 'tm',
				rule: { required: true },
			})
			expect(readFormInput('dt', readNativeInput(fixture.host, 'dt'))).toStrictEqual({
				control: 'datetime',
				name: 'dt',
				rule: { required: true },
			})
			expect(readFormInput('c', readNativeInput(fixture.host, 'c'))).toStrictEqual({
				control: 'color',
				name: 'c',
			})
			expect(readFormInput('ok', readNativeInput(fixture.host, 'ok'))).toStrictEqual({
				control: 'confirm',
				name: 'ok',
			})
			expect(readFormInput('h', readNativeInput(fixture.host, 'h'))).toStrictEqual({
				control: 'text',
				name: 'h',
				hidden: true,
			})
			expect(readFormInput('f', readNativeInput(fixture.host, 'f'))).toStrictEqual({
				control: 'file',
				name: 'f',
				multiple: true,
				accept: ['image/png', '.jpg'],
			})
			const monthError = captureError(() => readFormInput('m', readNativeInput(fixture.host, 'm')))
			const weekError = captureError(() => readFormInput('w', readNativeInput(fixture.host, 'w')))
			expect(isFormBindingError(monthError) && monthError.code === 'CONTROL').toBe(true)
			expect(monthError instanceof Error ? monthError.message : '').toContain('"m"')
			expect(isFormBindingError(weekError) && weekError.code === 'CONTROL').toBe(true)
			expect(weekError instanceof Error ? weekError.message : '').toContain('"w"')
		} finally {
			fixture.destroy()
		}
	})

	it('maps textarea, select, checkbox groups, and radio groups and refuses duplicate or mixed populations', () => {
		const fixture = createMarkupForm(
			'<form><label>Bio<textarea name="bio" placeholder="Write" required>Hello</textarea></label><label>Country<select name="country" required><option value="">Choose</option><option value="lv" selected>Latvia</option><option value="ee">Estonia</option></select></label><select multiple name="tags" required><option value="a" selected>A</option><option value="b">B</option></select><fieldset><legend>Topics</legend><label><input type="checkbox" name="topics" value="news" checked required>News</label><label><input type="checkbox" name="topics" value="tips">Tips</label></fieldset><fieldset><legend>Plan</legend><label><input type="radio" name="plan" value="free" required>Free</label><label><input type="radio" name="plan" value="pro" checked>Pro</label></fieldset><input name="dup"><input name="dup"><input type="checkbox" name="mix" value="1"><input type="hidden" name="mix" value="0"></form>',
		)
		try {
			const bio = requireValue(fixture.element.querySelector('textarea'))
			const selects = Array.from(fixture.element.querySelectorAll('select'))
			const topics = Array.from(
				fixture.element.querySelectorAll<HTMLInputElement>('input[name="topics"]'),
			)
			const plan = Array.from(
				fixture.element.querySelectorAll<HTMLInputElement>('input[name="plan"]'),
			)
			const dup = Array.from(
				fixture.element.querySelectorAll<HTMLInputElement>('input[name="dup"]'),
			)
			const mix = Array.from(
				fixture.element.querySelectorAll<HTMLInputElement>('input[name="mix"]'),
			)
			expect(readFormField('bio', [bio])).toStrictEqual({
				control: 'editor',
				name: 'bio',
				label: 'Bio',
				placeholder: 'Write',
				rule: { required: true },
			})
			expect(readFormField('country', [requireValue(selects[0])])).toStrictEqual({
				control: 'select',
				name: 'country',
				label: 'Country',
				choices: [
					{ value: 'lv', label: 'Latvia' },
					{ value: 'ee', label: 'Estonia' },
				],
				open: true,
				rule: { required: true },
			})
			expect(readFormField('tags', [requireValue(selects[1])])).toStrictEqual({
				control: 'list',
				name: 'tags',
				rule: { required: true },
			})
			expect(readFormField('topics', topics)).toStrictEqual({
				control: 'checkbox',
				name: 'topics',
				label: 'Topics',
				choices: [
					{ value: 'news', label: 'News' },
					{ value: 'tips', label: 'Tips' },
				],
			})
			expect(readFormField('plan', plan)).toStrictEqual({
				control: 'select',
				name: 'plan',
				label: 'Plan',
				choices: [
					{ value: 'free', label: 'Free' },
					{ value: 'pro', label: 'Pro' },
				],
				rule: { required: true },
			})
			expect(() => readFormField('empty', [])).toThrow(FormBindingError)
			expect(() => readFormField('dup', dup)).toThrow(FormBindingError)
			expect(() => readFormField('mix', mix)).toThrow(FormBindingError)
		} finally {
			fixture.destroy()
		}
	})
})

describe('readForm browser unknowns and stopping standard', () => {
	it('requires the whole radio group when one radio declares required', () => {
		const fixture = createMarkupForm(
			'<form><fieldset><legend>Plan</legend><label><input type="radio" name="plan" value="free" required>Free</label><label><input type="radio" name="plan" value="pro">Pro</label></fieldset><button type="submit">Save</button></form>',
		)
		try {
			const radios = Array.from(fixture.element.querySelectorAll<HTMLInputElement>('input'))
			expect(radios.every((radio) => radio.validity.valueMissing)).toBe(true)
			const projection = readForm(fixture.element)
			expect(projection.schema.fields[0]?.rule).toStrictEqual({ required: true })
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model)
			try {
				expect(model.valid).toBe(false)
				fixture.element.requestSubmit()
				expect(model.pending).toBeUndefined()
				requireValue(radios[1]).checked = true
				requireValue(radios[1]).dispatchEvent(new Event('change', { bubbles: true }))
				expect(radios.every((radio) => radio.validity.valid)).toBe(true)
				expect(model.valid).toBe(true)
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})

	it('refuses a required textarea holding blanks alone even though it is valid natively', () => {
		const fixture = createMarkupForm(
			'<form><textarea name="reply" required></textarea><button type="submit">Send</button></form>',
		)
		try {
			const area = requireValue(fixture.element.querySelector('textarea'))
			area.value = '   \t  '
			expect(area.validity.valid).toBe(true)
			const projection = readForm(fixture.element)
			expect(Object.hasOwn(projection.values, 'reply')).toBe(false)
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model)
			try {
				expect(model.valid).toBe(false)
				fixture.element.requestSubmit()
				expect(model.pending).toBeUndefined()
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})

	it('bars a hidden input from native validation and omits required from its schema field', () => {
		const fixture = createMarkupForm(
			'<form><input type="hidden" name="token" required><button type="submit">Send</button></form>',
		)
		try {
			const hidden = readNativeInput(fixture.host, 'token')
			expect(hidden.willValidate).toBe(false)
			expect(hidden.validity.valid).toBe(true)
			const projection = readForm(fixture.element)
			expect(projection.schema.fields[0]).toStrictEqual({
				control: 'text',
				name: 'token',
				hidden: true,
			})
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model)
			try {
				expect(model.valid).toBe(true)
				fixture.element.requestSubmit()
				expect(model.pending).toBeDefined()
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})

	it('reads controls under a disabled fieldset and inside its first legend while excluding only the body', () => {
		const fixture = createMarkupForm(
			'<form><fieldset disabled><legend><input name="legend" value="kept"></legend><input name="body" value="held"></fieldset></form>',
		)
		try {
			const legend = readNativeInput(fixture.host, 'legend')
			const body = readNativeInput(fixture.host, 'body')
			expect(legend.matches(':disabled')).toBe(false)
			expect(body.matches(':disabled')).toBe(true)
			const projection = readForm(fixture.element)
			expect(projection.schema.fields.map((field) => field.name)).toStrictEqual(['legend', 'body'])
			expect(projection.schema.fields.every((field) => field.disabled === undefined)).toBe(true)
			expect(projection.values).toStrictEqual({ legend: 'kept', body: 'held' })
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model)
			try {
				expect(model.disabled.has('legend')).toBe(false)
				expect(model.disabled.has('body')).toBe(true)
				expect(legend.value).toBe('kept')
				expect(body.value).toBe('held')
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})

	it('keeps a live value different from its markup default across read and binding open', () => {
		const fixture = createMarkupForm(
			'<form><input name="city" value="Riga"><input type="checkbox" name="ok" checked><input type="password" name="secret"></form>',
		)
		try {
			const city = readNativeInput(fixture.host, 'city')
			const ok = readNativeInput(fixture.host, 'ok')
			const secret = readNativeInput(fixture.host, 'secret')
			city.value = 'Tallinn'
			ok.checked = false
			secret.value = 'typed-before-read'
			const before = readNativeState(fixture.element)
			const projection = readForm(fixture.element)
			expect(projection.schema.fields[0]).toStrictEqual({ control: 'text', name: 'city' })
			expect(projection.schema.fields[1]).toStrictEqual({ control: 'confirm', name: 'ok' })
			expect(projection.values).toStrictEqual({
				city: 'Tallinn',
				ok: false,
				secret: 'typed-before-read',
			})
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model)
			try {
				expect(readNativeState(fixture.element)).toStrictEqual(before)
				expect(city.value).toBe('Tallinn')
				expect(ok.checked).toBe(false)
				expect(secret.value).toBe('typed-before-read')
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})

	it('reads a select whose first option has an empty value as no answer', () => {
		const fixture = createMarkupForm(
			'<form><label>Country <select name="country" required><option value="">Choose a country</option><option value="lv">Latvia</option></select></label><button type="submit">Save</button></form>',
		)
		try {
			const select = requireValue(fixture.element.querySelector('select'))
			expect(select.value).toBe('')
			const projection = readForm(fixture.element)
			expect(projection.schema.fields[0]).toStrictEqual({
				control: 'select',
				name: 'country',
				label: 'Country',
				choices: [{ value: 'lv', label: 'Latvia' }],
				open: true,
				rule: { required: true },
			})
			expect(Object.hasOwn(projection.values, 'country')).toBe(false)
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model)
			try {
				expect(model.valid).toBe(false)
				fixture.element.requestSubmit()
				expect(model.pending).toBeUndefined()
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})

	it('gives no value and refuses nothing for a control holding bad input', async () => {
		const fixture = createMarkupForm('<form><input type="number" name="age"></form>')
		try {
			const age = readNativeInput(fixture.host, 'age')
			await userEvent.click(age)
			await userEvent.keyboard('-')
			expect(age.validity.badInput).toBe(true)
			const projection = readForm(fixture.element)
			expect(auditSchema(projection.schema)).toStrictEqual([])
			expect(Object.hasOwn(projection.values, 'age')).toBe(false)
		} finally {
			fixture.destroy()
		}
	})

	it('refuses a schema that fails auditSchema without writing to the page', () => {
		const fixture = createMarkupForm(
			'<form><input type="radio" name="plan" value="dup"><input type="radio" name="plan" value="dup"></form>',
		)
		try {
			const before = fixture.host.innerHTML
			const error = captureError(() => readForm(fixture.element))
			expect(isFormBindingError(error) && error.code === 'CONTROL').toBe(true)
			expect(error instanceof Error ? error.message : '').toContain('"plan"')
			expect(fixture.host.innerHTML).toBe(before)
		} finally {
			fixture.destroy()
		}
	})

	it('projects a full multi-control form that audits cleanly and binds without changing answers', () => {
		const fixture = createMarkupForm(
			'<form><label>Name<input name="name" value="Ada" required></label><label>Age<input type="number" name="age" value="32" min="18"></label><label>Note<textarea name="note">Ready</textarea></label><label>Accept<input type="checkbox" name="accept" checked></label><select name="role"><option value="lead" selected>Lead</option></select><select multiple name="tags"><option value="core" selected>Core</option></select><input type="hidden" name="csrf" value="abc"></form>',
		)
		try {
			const before = readNativeState(fixture.element)
			const projection = readForm(fixture.element)
			expect(auditSchema(projection.schema)).toStrictEqual([])
			expect(
				Object.entries(projection.values).every(([name, value]) => {
					const field = projection.schema.fields.find((entry) => entry.name === name)
					return field !== undefined && matchesField(field, value)
				}),
			).toBe(true)
			const errors = createRecorder<readonly [unknown]>()
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model, { on: { error: errors.handler } })
			try {
				expect(errors.count).toBe(0)
				expect(readNativeState(fixture.element)).toStrictEqual(before)
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})

	it('keeps every control with a markup default empty after binding when emptied before readForm', () => {
		const fixture = createMarkupForm(
			'<form><input name="text" value="Ada"><textarea name="editor">First</textarea><input type="number" name="count" value="5"><input type="date" name="born" value="2026-08-15"><select name="country"><option value="">Choose</option><option value="lv" selected>Latvia</option></select><select multiple name="tags"><option value="a" selected>A</option><option value="b">B</option></select><input type="checkbox" name="topics" value="a" checked><input type="checkbox" name="topics" value="b"><input type="radio" name="plan" value="a" checked><input type="radio" name="plan" value="b"></form>',
		)
		try {
			const text = readNativeInput(fixture.host, 'text')
			const editor = requireValue(fixture.element.querySelector('textarea'))
			const count = readNativeInput(fixture.host, 'count')
			const born = readNativeInput(fixture.host, 'born')
			const country = requireValue(
				fixture.element.querySelector<HTMLSelectElement>('select[name="country"]'),
			)
			const tags = requireValue(
				fixture.element.querySelector<HTMLSelectElement>('select[name="tags"]'),
			)
			const topics = Array.from(
				fixture.element.querySelectorAll<HTMLInputElement>('input[name="topics"]'),
			)
			const plan = Array.from(
				fixture.element.querySelectorAll<HTMLInputElement>('input[name="plan"]'),
			)
			text.value = ''
			editor.value = ''
			count.value = ''
			born.value = ''
			country.value = ''
			tags.selectedIndex = -1
			requireValue(topics[0]).checked = false
			requireValue(plan[0]).checked = false

			const before = readNativeState(fixture.element)
			const projection = readForm(fixture.element)
			expect(projection.schema.fields.every((field) => !('default' in field))).toBe(true)
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model)
			try {
				expect(readNativeState(fixture.element)).toStrictEqual(before)
				expect(text.value).toBe('')
				expect(editor.value).toBe('')
				expect(count.value).toBe('')
				expect(born.value).toBe('')
				expect(country.value).toBe('')
				expect(Array.from(tags.selectedOptions)).toStrictEqual([])
				expect(topics.map((box) => box.checked)).toStrictEqual([false, false])
				expect(plan.map((radio) => radio.checked)).toStrictEqual([false, false])
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})

	it('leaves a defaulted number input holding bad input without its markup default after binding', async () => {
		const fixture = createMarkupForm('<form><input type="number" name="bad" value="5"></form>')
		try {
			const bad = readNativeInput(fixture.host, 'bad')
			bad.value = ''
			await userEvent.click(bad)
			await userEvent.keyboard('-')
			expect(bad.validity.badInput).toBe(true)
			expect(bad.value).toBe('')
			const projection = readForm(fixture.element)
			expect(projection.schema.fields[0]).toStrictEqual({ control: 'number', name: 'bad' })
			expect(Object.hasOwn(projection.values, 'bad')).toBe(false)
			expect(bad.validity.badInput).toBe(true)
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model)
			try {
				expect(bad.value).toBe('')
				expect(Object.hasOwn(model.values, 'bad')).toBe(false)
				expect(bad.validity.badInput).toBe(false)
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})

	it('returns bound answers to what the page held at the read when clearing the document', () => {
		const fixture = createMarkupForm(
			'<form><input name="city" value="Riga"><input name="note" value="Initial"><input type="checkbox" name="ok" checked></form>',
		)
		try {
			const city = readNativeInput(fixture.host, 'city')
			const note = readNativeInput(fixture.host, 'note')
			const ok = readNativeInput(fixture.host, 'ok')
			city.value = 'Tallinn'
			note.value = ''
			ok.checked = false
			const projection = readForm(fixture.element)
			expect(projection.values).toStrictEqual({ city: 'Tallinn', ok: false })
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model)
			try {
				editNativeAnswer(fixture.host, 'city', 'Vilnius')
				editNativeAnswer(fixture.host, 'note', 'Draft')
				editNativeAnswer(fixture.host, 'ok', true)
				expect(model.dirty).toBe(true)
				model.clear()
				expect(model.values).toStrictEqual({ city: 'Tallinn', ok: false })
				expect(city.value).toBe('Tallinn')
				expect(note.value).toBe('')
				expect(ok.checked).toBe(false)
				expect(model.dirty).toBe(false)
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})

	it('returns bound controls to read answers and unbound controls to markup defaults on native form reset', () => {
		const fixture = createMarkupForm(
			'<form><input name="city" value="Riga"><input name="note" value="Initial"><output name="status">Ready</output></form>',
		)
		try {
			const city = readNativeInput(fixture.host, 'city')
			const note = readNativeInput(fixture.host, 'note')
			const status = requireValue(fixture.element.querySelector('output'))
			city.value = 'Tallinn'
			note.value = ''
			const projection = readForm(fixture.element)
			const model = createForm(projection.schema, { values: projection.values })
			const binding = createFormBinding(fixture.element, model)
			try {
				editNativeAnswer(fixture.host, 'city', 'Vilnius')
				editNativeAnswer(fixture.host, 'note', 'Draft')
				status.value = 'Changed'
				fixture.element.reset()
				expect(model.values).toStrictEqual({ city: 'Tallinn' })
				expect(city.value).toBe('Tallinn')
				expect(note.value).toBe('')
				expect(status.value).toBe('Ready')
				expect(model.dirty).toBe(false)
			} finally {
				binding.destroy()
				model.destroy()
			}
		} finally {
			fixture.destroy()
		}
	})
})
