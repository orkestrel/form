import { ValidationGate } from '../../setup.js'
import type { FormControl } from '@src/browser'
import type { FieldRule, FormSubmission } from '@src/core'
import type { NativeFormFixture } from '../../setupBrowser.js'
import { createFormBinding, FormBindingError, isFormBindingError } from '@src/browser'
import { createForm } from '@src/core'
import { isArray } from '@orkestrel/contract'
import { createRecorder, requireValue, waitForDelay } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import {
	createNativeFormFixture,
	disturbNativeState,
	editNativeAnswer,
	fillNativeCard,
	readNativeInput,
	readNativeState,
} from '../../setupBrowser.js'

describe('open list reset and presentation', () => {
	it('claims enabled options in base order and preserves desired list order', () => {
		// Base: e013983:src/browser/FormBinding.ts:556.
		const values = Array.from({ length: 1024 }, (_, index) => `value${index}`)
		const fixture = createNativeFormFixture(
			{ fields: [{ control: 'list', name: 'to' }] },
			`<form><select multiple name="to"><option disabled value="value0">Disabled</option>${values
				.map((value) => `<option value="${value}">${value}</option>`)
				.join('')}<option value="value0">Duplicate</option></select></form>`,
		)
		try {
			const select = requireValue(fixture.element.querySelector('select'))
			const original = Array.from(select.options)
			fixture.document.fill('to', values.toReversed())
			expect(Array.from(select.selectedOptions, (option) => option.value)).toEqual(
				values.toReversed(),
			)
			expect(select.selectedOptions.item(1023)).toBe(original[1])
			expect(original[0]?.selected).toBe(false)
			expect(original.at(-1)?.selected).toBe(false)
		} finally {
			fixture.destroy()
		}
	})

	it('emits no write for an unchanged list reset', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ control: 'list', name: 'to', default: ['a'] }] },
			'<form><select multiple name="to"><option selected value="a">A</option></select></form>',
		)
		try {
			const writes: unknown[] = []
			fixture.binding.emitter.on('write', (control) => writes.push(control))
			fixture.element.reset()
			expect(writes).toHaveLength(0)
			fixture.document.fill('to', ['b'])
			writes.length = 0
			fixture.element.reset()
			expect(writes).toHaveLength(1)
		} finally {
			fixture.destroy()
		}
	})

	it('restores authored disabled selections on reset', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ control: 'list', name: 'to' }] },
			'<form><select multiple name="to"><option selected disabled value="a">A</option><optgroup disabled label="disabled"><option selected value="b">B</option></optgroup><option selected value="c">C</option></select></form>',
		)
		try {
			fixture.element.reset()
			const select = fixture.element.querySelector('select')
			if (select === null) throw new Error('Missing select')
			expect(fixture.document.values.to).toEqual(['c'])
			expect(new FormData(fixture.element).getAll('to')).toEqual(['c'])
			expect(Array.from(select.options, (option) => option.selected)).toEqual([true, true, true])
		} finally {
			fixture.destroy()
		}
	})

	it('retains summary IDs on external presenting inputs across refresh', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ control: 'list', name: 'to', rule: { required: true } }] },
			'<form><select name="to" multiple hidden></select><div data-summary></div></form><input data-presentation>',
		)
		fixture.binding.destroy()
		const select = fixture.element.querySelector('select')
		const presentation = fixture.host.querySelector('input')
		const summary = fixture.element.querySelector('div')
		if (select === null || presentation === null || summary === null)
			throw new Error('Missing controls')
		const binding = createFormBinding(fixture.element, fixture.document, {
			presentations: new Map([[select, presentation]]),
			summary,
		})
		try {
			fixture.document.touch('to')
			const id = presentation.id
			expect(id).not.toBe('')
			binding.refresh()
			expect(presentation.id).toBe(id)
			expect(summary.querySelector('a')?.hash).toBe(`#${id}`)
			fixture.element.requestSubmit()
			expect(document.activeElement).toBe(presentation)
			select.remove()
			binding.refresh()
			expect(presentation.id).toBe('')
			expect(presentation.hasAttribute('aria-invalid')).toBe(false)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('leaves a select moved to another form by a clear listener untouched', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ control: 'list', name: 'to' }] },
			'<form><select multiple name="to"><option selected value="a">A</option></select></form><form data-other></form>',
		)
		try {
			const select = fixture.element.querySelector('select')
			const other = fixture.host.querySelector('[data-other]')
			if (select === null || other === null) throw new Error('Missing controls')
			fixture.document.fill('to', ['b'])
			fixture.document.emitter.on('clear', () => other.append(select))
			fixture.element.reset()
			expect(select.form).toBe(other)
			expect(Array.from(select.selectedOptions, (option) => option.value)).toEqual(['b'])
		} finally {
			fixture.destroy()
		}
	})
})

describe('open list binding', () => {
	it('discovers dynamic options and posts repeated values without a closed vocabulary', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ control: 'list', name: 'to', rule: { email: true } }] },
			'<form><select multiple name="to"></select></form>',
		)
		try {
			const select = requireValue(fixture.element.querySelector('select'))
			select.add(new Option('Contact', 'contact@example.test', true, true))
			select.add(new Option('Harbor', 'harbor@newclient.test', true, true))
			select.dispatchEvent(new Event('input', { bubbles: true }))
			expect(fixture.document.values.to).toEqual(['contact@example.test', 'harbor@newclient.test'])
			expect(fixture.document.errors).toEqual([])
			expect(new FormData(fixture.element).getAll('to')).toEqual([
				'contact@example.test',
				'harbor@newclient.test',
			])
			select.options[0]?.remove()
			select.dispatchEvent(new Event('change', { bubbles: true }))
			expect(fixture.document.values.to).toEqual(['harbor@newclient.test'])
			fixture.element.requestSubmit()
			expect(fixture.document.pending?.values.to).toEqual(['harbor@newclient.test'])
		} finally {
			fixture.destroy()
		}
	})

	it('projects absent options, order, and duplicate entries before the write hook', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ control: 'list', name: 'to' }] },
			'<form><select multiple name="to"><option value="a">A</option><option value="b">B</option></select></form>',
		)
		try {
			const writes = createRecorder<readonly [readonly FormDataEntryValue[]]>()
			fixture.binding.emitter.on('write', () =>
				writes.handler(new FormData(fixture.element).getAll('to')),
			)
			fixture.document.fill('to', ['b', 'a', 'b', 'free'])
			expect(writes.calls).toEqual([[['b', 'a', 'b', 'free']]])
			fixture.binding.read()
			expect(fixture.document.values.to).toEqual(['b', 'a', 'b', 'free'])
			fixture.document.fill('to', ['a'])
			expect(new FormData(fixture.element).getAll('to')).toEqual(['a'])
		} finally {
			fixture.destroy()
		}
	})

	it('restores authored options, groups, and selection on reset after additions and removals', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ control: 'list', name: 'to', default: ['contact@example.test'] }] },
			'<form><select multiple name="to"><optgroup label="Contacts"><option value="contact@example.test" selected>Contact</option><option value="other@example.test">Other</option></optgroup></select></form>',
		)
		try {
			const select = requireValue(fixture.element.querySelector('select'))
			select.replaceChildren(new Option('Harbor', 'harbor@newclient.test', true, true))
			fixture.binding.read()
			const receipt = fixture.document.prepare()
			if (!receipt.success) throw new Error('Expected valid recipients')
			fixture.document.accept(receipt.value)
			fixture.element.reset()
			expect(select.querySelector('optgroup')?.label).toBe('Contacts')
			expect(
				Array.from(select.options, (option) => [
					option.text,
					option.value,
					option.selected,
					option.defaultSelected,
				]),
			).toEqual([
				['Contact', 'contact@example.test', true, true],
				['Other', 'other@example.test', false, false],
			])
			expect(fixture.document.values.to).toEqual(['contact@example.test'])
			expect(new FormData(fixture.element).getAll('to')).toEqual(['contact@example.test'])
			expect(fixture.document.touched.size).toBe(0)
		} finally {
			fixture.destroy()
		}
	})

	it('links and touches the presentation and shows each required, count, and entry failure once', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ control: 'list', name: 'to', rule: { required: true, maximum: 1, email: true } },
				],
			},
			'<form><select multiple name="to" hidden></select><input aria-describedby="hint"><button type="button">Leave</button><div data-summary></div></form>',
		)
		fixture.binding.destroy()
		const select = requireValue(fixture.element.querySelector('select'))
		const input = requireValue(fixture.element.querySelector('input'))
		const summary = requireValue(fixture.element.querySelector('div'))
		const binding = createFormBinding(fixture.element, fixture.document, {
			presentations: new Map([[select, input]]),
			summary,
		})
		try {
			input.focus()
			await userEvent.tab()
			expect(fixture.document.touched.has('to')).toBe(true)
			expect(fixture.host.querySelector('[data-form-feedback]')?.textContent).toBe(
				'This field is required',
			)
			expect(summary.querySelectorAll('li')).toHaveLength(1)
			const link = requireValue(summary.querySelector('a'))
			expect(link.hash).toBe(`#${input.id}`)
			await userEvent.click(link)
			expect(document.activeElement).toBe(input)
			expect(input.getAttribute('aria-invalid')).toBe('true')
			expect(input.getAttribute('aria-describedby')).toContain('hint form-feedback-')
			select.add(new Option('bad', 'bad', true, true))
			select.add(new Option('other', 'other', true, true))
			select.dispatchEvent(new Event('input', { bubbles: true }))
			expect(fixture.host.querySelector('[data-form-feedback]')?.textContent).toBe(
				'Must be at most 1\n"bad": Must be a valid email address\n"other": Must be a valid email address',
			)
			expect(summary.querySelectorAll('li')).toHaveLength(3)
			fixture.document.fill('to', ['harbor@newclient.test'])
			expect(select.validity.valid).toBe(true)
			expect(input.hasAttribute('aria-invalid')).toBe(false)
		} finally {
			binding.destroy()
			expect(input.getAttribute('aria-describedby')).toBe('hint')
			fixture.destroy()
		}
	})
})

describe('native binding', () => {
	it('preserves explicit fills queued by a write listener during mutation reconciliation', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'query', control: 'text', default: 'Saved' },
					{ name: 'other', control: 'text', default: 'Seed' },
				],
			},
			'<form><input name="query"></form>',
		)
		try {
			const input = readNativeInput(fixture.host, 'query')
			input.value = 'Unread'
			fixture.binding.emitter.on('write', (control) => {
				if (control.name === 'other') fixture.document.fill('query', 'Explicit')
			})
			const other = document.createElement('input')
			other.name = 'other'
			fixture.element.append(other)
			await waitForDelay()
			expect(fixture.document.values.query).toBe('Explicit')
			expect(input.value).toBe('Explicit')
		} finally {
			fixture.destroy()
		}
	})

	it('omits repeating a covered minimum when native step also fails', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'count', control: 'number', rule: { minimum: 5 } }] },
			'<form><input name="count" type="number" step="2"></form>',
		)
		try {
			editNativeAnswer(fixture.host, 'count', '2')
			expect(fixture.host.querySelector('[data-form-feedback]')?.textContent).toBe(
				'Must be at least 5\nUse a permitted value for this step',
			)
		} finally {
			fixture.destroy()
		}
	})

	it('gives the feedback and the summary target their ids on an origin with no crypto.randomUUID', () => {
		const descriptor = requireValue(Object.getOwnPropertyDescriptor(Crypto.prototype, 'randomUUID'))
		Object.defineProperty(Crypto.prototype, 'randomUUID', { configurable: true, value: undefined })
		try {
			const fixture = createNativeFormFixture(
				{ fields: [{ name: 'count', control: 'number', rule: { minimum: 5 } }] },
				'<form><input name="count" type="number"><div data-summary></div></form>',
			)
			fixture.binding.destroy()
			const input = readNativeInput(fixture.host, 'count')
			const summary = requireValue(fixture.element.querySelector('div'))
			const binding = createFormBinding(fixture.element, fixture.document, { summary })
			try {
				editNativeAnswer(fixture.host, 'count', '2')
				fixture.document.touch('count')
				const feedback = requireValue(fixture.host.querySelector('[data-form-feedback]'))
				expect(feedback.id).toMatch(/^form-feedback-[0-9a-f]{32}$/u)
				expect(input.id).toMatch(/^form-control-[0-9a-f]{32}$/u)
				expect(summary.querySelector('a')?.hash).toBe(`#${input.id}`)
			} finally {
				binding.destroy()
				fixture.destroy()
			}
		} finally {
			Object.defineProperty(Crypto.prototype, 'randomUUID', descriptor)
		}
	})

	it('keeps an unread script write until a refresh and answers a replacement control', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'query', control: 'text', default: 'Saved' }] },
			'<form><input name="query"></form>',
		)
		try {
			const input = readNativeInput(fixture.host, 'query')
			input.value = 'Unread'
			input.className = 'editing'
			await waitForDelay()
			expect(input.value).toBe('Unread')
			expect(fixture.document.values.query).toBe('Saved')
			fixture.binding.refresh()
			expect(input.value).toBe('Saved')
			input.remove()
			const replacement = document.createElement('input')
			replacement.name = 'query'
			replacement.value = 'Markup'
			fixture.element.append(replacement)
			await waitForDelay()
			expect(replacement.value).toBe('Saved')
		} finally {
			fixture.destroy()
		}
	})

	it('signals a completed multiple selection and stops painting when a write listener destroys', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{
						name: 'ports',
						control: 'checkbox',
						choices: [
							{ value: 'riga', label: 'Riga' },
							{ value: 'kiel', label: 'Kiel' },
						],
					},
				],
			},
			'<form><select name="ports" multiple><option>riga</option><option>kiel</option></select></form>',
		)
		const readings = createRecorder<readonly [readonly string[]]>()
		fixture.binding.emitter.on('write', (control) => {
			if (control instanceof HTMLSelectElement)
				readings.handler(Array.from(control.selectedOptions, (option) => option.value))
			fixture.binding.destroy()
		})
		try {
			fixture.document.fill('ports', ['riga', 'kiel'])
			expect(readings.calls).toEqual([[['riga', 'kiel']]])
			expect(fixture.host.querySelector('[data-form-feedback]')).toBeNull()
			expect(fixture.element.noValidate).toBe(false)
			fixture.document.fill('ports', [])
			expect(readings.count).toBe(1)
		} finally {
			fixture.destroy()
		}
	})

	it('ignores a presentation after its native control leaves the form and ignores the native focus hop', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'port', control: 'select', choices: [] }] },
			'<form><select name="port"></select><input></form>',
		)
		fixture.binding.destroy()
		const select = requireValue(fixture.element.querySelector('select'))
		const input = requireValue(fixture.element.querySelector('input'))
		const binding = createFormBinding(fixture.element, fixture.document, {
			presentations: new Map([[select, input]]),
		})
		try {
			select.focus()
			input.focus()
			expect(fixture.document.touched.has('port')).toBe(false)
			select.remove()
			input.blur()
			expect(fixture.document.touched.has('port')).toBe(false)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('touches and focuses through a presentation only while the map holds its pair', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'port', control: 'text', rule: { required: true } }] },
			'<form><input name="port"></form><input data-presentation>',
		)
		fixture.binding.destroy()
		const port = readNativeInput(fixture.host, 'port')
		const presentation = requireValue(
			fixture.host.querySelector<HTMLInputElement>('[data-presentation]'),
		)
		const presentations = new Map<FormControl, HTMLElement>()
		const binding = createFormBinding(fixture.element, fixture.document, { presentations })
		try {
			presentation.focus()
			presentation.blur()
			expect(fixture.document.touched.has('port')).toBe(false)
			presentations.set(port, presentation)
			presentation.focus()
			presentation.blur()
			expect(fixture.document.touched.has('port')).toBe(true)
			fixture.element.requestSubmit()
			expect(document.activeElement).toBe(presentation)
			presentations.delete(port)
			fixture.document.clear()
			presentation.blur()
			expect(fixture.document.touched.has('port')).toBe(false)
			fixture.element.requestSubmit()
			expect(document.activeElement).toBe(port)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('restores a presentation whose pair a write listener removes during the projection', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'port', control: 'text', rule: { required: true } }] },
			'<form><input name="port"><span aria-invalid="grammar">Port</span></form>',
			{ port: 'Riga' },
		)
		fixture.binding.destroy()
		const port = readNativeInput(fixture.host, 'port')
		const presentation = requireValue(fixture.element.querySelector('span'))
		const presentations = new Map([[port, presentation]])
		const binding = createFormBinding(fixture.element, fixture.document, {
			presentations,
			on: { write: () => presentations.delete(port) },
		})
		try {
			fixture.document.touch('port')
			expect(presentation.hasAttribute('aria-invalid')).toBe(false)
			fixture.document.fill('port', '')
			expect(port.getAttribute('aria-invalid')).toBe('true')
			expect(presentation.getAttribute('aria-invalid')).toBe('grammar')
			expect(presentation.hasAttribute('aria-describedby')).toBe(false)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('removes only its feedback token from attributes a page rewrote and reports the render', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'port', control: 'text', rule: { required: true } }] },
			'<form><input name="port"><span data-presentation>Port</span></form>',
		)
		fixture.binding.destroy()
		const port = readNativeInput(fixture.host, 'port')
		const presentation = requireValue(
			fixture.element.querySelector<HTMLElement>('[data-presentation]'),
		)
		const presentations = new Map([[port, presentation]])
		const renders = createRecorder<readonly []>()
		const binding = createFormBinding(fixture.element, fixture.document, {
			presentations,
			on: { render: renders.handler },
		})
		try {
			fixture.document.touch('port')
			const token = requireValue(presentation.getAttribute('aria-describedby'))
			presentation.setAttribute('aria-describedby', `${token} note`)
			presentation.setAttribute('aria-invalid', 'spelling')
			presentations.delete(port)
			renders.clear()
			binding.refresh()
			expect(presentation.getAttribute('aria-describedby')).toBe('note')
			expect(presentation.getAttribute('aria-invalid')).toBe('spelling')
			expect(renders.count).toBe(1)
			binding.refresh()
			expect(renders.count).toBe(1)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('keeps the bounds and answer of a range control that stops presenting another control', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'port', control: 'text', rule: { required: true } },
					{ name: 'load', control: 'number', rule: { maximum: 200 } },
				],
			},
			'<form><input name="port"><input type="range" name="load"></form>',
			{ load: 150 },
		)
		fixture.binding.destroy()
		const port = readNativeInput(fixture.host, 'port')
		const load = readNativeInput(fixture.host, 'load')
		const presentations = new Map([[port, load]])
		const writes = createRecorder<readonly [FormControl]>()
		const binding = createFormBinding(fixture.element, fixture.document, { presentations })
		try {
			fixture.document.touch('port')
			binding.emitter.on('write', writes.handler)
			presentations.delete(port)
			binding.refresh()
			expect(load.max).toBe('200')
			expect(load.value).toBe('150')
			expect(load.hasAttribute('aria-describedby')).toBe(false)
			expect(writes.count).toBe(0)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('releases cancelled external button presses and discards deferred touch on reset and destroy', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', rule: { required: true } }] },
			'<form id="deferred-form"><input name="name"></form><button form="deferred-form" type="button"><span>Cancel</span></button>',
		)
		fixture.binding.destroy()
		const binding = createFormBinding(fixture.element, fixture.document, { defer: true })
		try {
			const input = readNativeInput(fixture.host, 'name')
			const button = requireValue(fixture.host.querySelector('button'))
			const label = requireValue(button.querySelector('span'))
			input.focus()
			label.dispatchEvent(
				new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerId: 7 }),
			)
			button.focus()
			expect(fixture.document.touched.has('name')).toBe(false)
			button.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7 }))
			await expect.poll(() => fixture.document.touched.has('name')).toBe(true)
			fixture.document.clear()
			input.focus()
			label.dispatchEvent(
				new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerId: 8 }),
			)
			button.focus()
			fixture.element.reset()
			button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 8 }))
			await waitForDelay()
			expect(fixture.document.touched.has('name')).toBe(false)
			input.focus()
			label.dispatchEvent(
				new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerId: 9 }),
			)
			button.focus()
			button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 9 }))
			binding.destroy()
			await waitForDelay()
			expect(fixture.document.touched.has('name')).toBe(false)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('signals completed select writes and touches through its presentation', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [{ name: 'port', control: 'select', choices: [{ value: 'riga', label: 'Riga' }] }],
			},
			'<form><select name="port" hidden><option value="">Choose</option><option value="riga">Riga</option></select><input aria-label="Port"><button type="button">Next</button></form>',
		)
		fixture.binding.destroy()
		const select = requireValue(fixture.element.querySelector('select'))
		const input = requireValue(fixture.element.querySelector('input'))
		const writes = createRecorder<readonly [string]>()
		const binding = createFormBinding(fixture.element, fixture.document, {
			presentations: new Map([[select, input]]),
			on: {
				write: (control) => {
					writes.handler(control.value)
					input.value = select.selectedOptions[0]?.textContent ?? ''
				},
			},
		})
		try {
			fixture.document.fill('port', 'riga')
			expect(writes.calls).toEqual([['riga']])
			expect(input.value).toBe('Riga')
			binding.refresh()
			expect(writes.count).toBe(1)
			await userEvent.click(input)
			await userEvent.tab()
			expect(fixture.document.touched.has('port')).toBe(true)
			expect(fixture.document.values.port).toBe('riga')
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('keeps feedback still through the first footer press and touches after activation', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', rule: { required: true } }] },
			'<form><input name="name"><button type="button">Cancel</button></form>',
		)
		fixture.binding.destroy()
		const binding = createFormBinding(fixture.element, fixture.document, { defer: true })
		const clicks = createRecorder<readonly [boolean]>()
		const button = requireValue(fixture.element.querySelector('button'))
		button.addEventListener('click', () => clicks.handler(fixture.document.touched.has('name')))
		try {
			const input = readNativeInput(fixture.host, 'name')
			await userEvent.click(input)
			await userEvent.click(button)
			expect(clicks.calls).toEqual([[false]])
			await expect.poll(() => fixture.document.touched.has('name')).toBe(true)
			fixture.document.clear()
			await userEvent.click(input)
			await userEvent.tab()
			expect(fixture.document.touched.has('name')).toBe(true)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('holds deferred touch after a stopped reset press until the reset runs or focus moves', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', rule: { required: true } }] },
			'<form><input name="name"><button type="reset">Discard</button><button type="button">Other</button></form>',
		)
		fixture.binding.destroy()
		const binding = createFormBinding(fixture.element, fixture.document, { defer: true })
		const gate = new AbortController()
		const armed = new Set<Element>()
		const resets = createRecorder<readonly [boolean]>()
		const discard = requireValue(fixture.element.querySelector('button[type="reset"]'))
		const other = requireValue(fixture.element.querySelector('button[type="button"]'))
		// The gate holds a resting press back before any page listener reads it and arms; an armed
		// press passes and disarms, and leaving the button disarms it.
		window.addEventListener(
			'click',
			(event) => {
				if (!event.composedPath().includes(discard)) return
				if (armed.delete(discard)) return
				armed.add(discard)
				event.preventDefault()
				event.stopImmediatePropagation()
			},
			{ capture: true, signal: gate.signal },
		)
		discard.addEventListener('focusout', () => armed.delete(discard), { signal: gate.signal })
		fixture.element.addEventListener('reset', () =>
			resets.handler(fixture.document.touched.has('name')),
		)
		try {
			const input = readNativeInput(fixture.host, 'name')
			await userEvent.click(input)
			await userEvent.click(discard)
			await waitForDelay()
			expect(document.activeElement).toBe(discard)
			expect(fixture.document.touched.has('name')).toBe(false)
			await userEvent.click(discard)
			await waitForDelay()
			expect(resets.calls).toEqual([[false]])
			expect(fixture.document.touched.has('name')).toBe(false)

			await userEvent.click(input)
			await userEvent.click(discard)
			await waitForDelay()
			expect(fixture.document.touched.has('name')).toBe(false)
			await userEvent.tab()
			expect(document.activeElement).toBe(other)
			expect(fixture.document.touched.has('name')).toBe(true)

			fixture.document.clear()
			await userEvent.click(input)
			await userEvent.click(discard)
			await waitForDelay()
			expect(fixture.document.touched.has('name')).toBe(false)
			await userEvent.click(other)
			await waitForDelay()
			expect(document.activeElement).toBe(other)
			expect(fixture.document.touched.has('name')).toBe(true)

			fixture.document.clear()
			await userEvent.click(input)
			await userEvent.tab()
			expect(fixture.document.touched.has('name')).toBe(true)
		} finally {
			gate.abort()
			binding.destroy()
			fixture.destroy()
		}
	})

	it('applies deferred touch after a release away from the button and holds one on it', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', rule: { required: true } }] },
			'<form><input name="name"><button type="button">Hold</button></form>',
		)
		fixture.binding.destroy()
		const binding = createFormBinding(fixture.element, fixture.document, { defer: true })
		const button = requireValue(fixture.element.querySelector('button'))
		try {
			const input = readNativeInput(fixture.host, 'name')
			input.focus()
			button.dispatchEvent(
				new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerId: 11 }),
			)
			button.focus()
			expect(fixture.document.touched.has('name')).toBe(false)
			document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 11 }))
			await waitForDelay()
			expect(fixture.document.touched.has('name')).toBe(true)

			fixture.document.clear()
			input.focus()
			button.dispatchEvent(
				new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerId: 12 }),
			)
			button.focus()
			button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 12 }))
			await waitForDelay()
			expect(fixture.document.touched.has('name')).toBe(false)
			input.focus()
			expect(fixture.document.touched.has('name')).toBe(true)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('holds deferred touch after a press whose click a target listener prevented', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', rule: { required: true } }] },
			'<form><input name="name"><button type="button">Hold</button></form>',
		)
		fixture.binding.destroy()
		const binding = createFormBinding(fixture.element, fixture.document, { defer: true })
		const button = requireValue(fixture.element.querySelector('button'))
		button.addEventListener('click', (event) => event.preventDefault())
		try {
			const input = readNativeInput(fixture.host, 'name')
			await userEvent.click(input)
			await userEvent.click(button)
			await waitForDelay()
			expect(fixture.document.touched.has('name')).toBe(false)
			await userEvent.click(input)
			expect(fixture.document.touched.has('name')).toBe(true)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('prefers rule messages for native constraints without hiding independent failures', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'email', control: 'text', rule: { required: true, email: true } },
					{ name: 'count', control: 'number', rule: { minimum: 5 } },
				],
			},
			'<form><input name="email" type="email"><input name="count" type="number" step="2"></form>',
		)
		try {
			fixture.document.touch('email')
			const feedback = requireValue(fixture.host.querySelector('[data-form-feedback="email"]'))
			expect(feedback.textContent).toBe('This field is required')
			editNativeAnswer(fixture.host, 'email', 'invalid')
			expect(feedback.textContent).toBe(fixture.document.errors[0]?.message)
			const input = readNativeInput(fixture.host, 'email')
			input.setCustomValidity('The address is unavailable')
			fixture.binding.refresh()
			expect(feedback.textContent).toContain('The address is unavailable')
			editNativeAnswer(fixture.host, 'count', '2')
			const count = readNativeInput(fixture.host, 'count')
			expect(count.validity.rangeUnderflow).toBe(true)
			expect(count.validity.stepMismatch).toBe(true)
			expect(count.validationMessage).not.toBe('Must be at least 5')
		} finally {
			fixture.destroy()
		}
	})

	it('discovers, validates, and links a revealed password', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'password', control: 'password', rule: { required: true } }] },
			'<form><input name="password" type="password"><aside></aside></form>',
		)
		fixture.binding.destroy()
		const summary = requireValue(fixture.host.querySelector('aside'))
		const binding = createFormBinding(fixture.element, fixture.document, { summary })
		try {
			const input = readNativeInput(fixture.host, 'password')
			input.type = 'text'
			binding.refresh()
			fixture.element.requestSubmit()
			expect(input.getAttribute('aria-invalid')).toBe('true')
			const link = requireValue(summary.querySelector('a'))
			await userEvent.click(link)
			expect(document.activeElement).toBe(input)
			await userEvent.keyboard('visible secret')
			expect(fixture.document.values.password).toBe('visible secret')
			input.type = 'password'
			binding.refresh()
			expect(input.value).toBe('visible secret')
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('retains typing when a target listener mutates observed attributes', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'query', control: 'text' }] },
			'<form><input name="query"><div>Matches</div></form>',
		)
		try {
			const input = readNativeInput(fixture.host, 'query')
			const matches = requireValue(fixture.element.querySelector('div'))
			input.addEventListener('input', () => {
				matches.hidden = !matches.hidden
			})
			await userEvent.click(input)
			await userEvent.keyboard('harbor')
			expect(input.value).toBe('harbor')
			expect(fixture.document.values.query).toBe('harbor')
			fixture.document.fill('query', 'Port')
			expect(input.value).toBe('Port')
		} finally {
			fixture.destroy()
		}
	})

	it('keeps a typed minus sign while a page listener writes text', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'count', control: 'number' }] },
			'<form><input type="number" name="count"><p></p></form>',
		)
		try {
			const input = readNativeInput(fixture.host, 'count')
			const paragraph = requireValue(fixture.element.querySelector('p'))
			input.addEventListener('input', () => {
				paragraph.textContent = 'Edited'
			})
			await userEvent.click(input)
			await userEvent.keyboard('-5')
			expect(input.value).toBe('-5')
			expect(fixture.document.values.count).toBe(-5)
		} finally {
			fixture.destroy()
		}
	})

	it('keeps a tick and its document answer when a page listener enables a required field', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'gift', control: 'confirm' },
					{ name: 'note', control: 'text', rule: { required: true } },
				],
			},
			'<form><input type="checkbox" name="gift"><fieldset disabled><input name="note"></fieldset></form>',
		)
		try {
			const box = readNativeInput(fixture.host, 'gift')
			const fieldset = requireValue(fixture.element.querySelector('fieldset'))
			box.addEventListener('click', () => {
				fieldset.disabled = !box.checked
			})
			await userEvent.click(box)
			await waitForDelay()
			expect(box.checked).toBe(true)
			expect(fixture.document.values.gift).toBe(true)
			expect(fixture.document.disabled.has('note')).toBe(false)
		} finally {
			fixture.destroy()
		}
	})

	it('keeps a tick when a page listener moves the state of another field in the document', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{
						name: 'topics',
						control: 'checkbox',
						choices: ['enable', 'touch', 'invalidate', 'disable'].map((value) => ({
							value,
							label: value,
						})),
					},
					{ name: 'address', control: 'text', disabled: true },
				],
			},
			'<form><input type="checkbox" name="topics" value="enable"><input type="checkbox" name="topics" value="touch"><input type="checkbox" name="topics" value="invalidate"><input type="checkbox" name="topics" value="disable"><input name="address"></form>',
		)
		try {
			const [enable, touch, invalidate, disable] = fixture.element.querySelectorAll('input')
			requireValue(enable).addEventListener('click', () => fixture.document.enable('address'))
			requireValue(touch).addEventListener('click', () => fixture.document.touch('address'))
			requireValue(invalidate).addEventListener('click', () =>
				fixture.document.invalidate('address', 'Unknown address'),
			)
			requireValue(disable).addEventListener('click', () => fixture.document.disable('address'))
			await userEvent.click(requireValue(enable))
			expect(fixture.document.values.topics).toEqual(['enable'])
			expect(fixture.document.disabled.has('address')).toBe(false)
			await userEvent.click(requireValue(touch))
			expect(fixture.document.values.topics).toEqual(['enable', 'touch'])
			await userEvent.click(requireValue(invalidate))
			expect(fixture.document.values.topics).toEqual(['enable', 'touch', 'invalidate'])
			await userEvent.click(requireValue(disable))
			expect(fixture.document.values.topics).toEqual(['enable', 'touch', 'invalidate', 'disable'])
			expect(fixture.document.disabled.has('address')).toBe(true)
		} finally {
			fixture.destroy()
		}
	})

	it('repaints an unread tick when a page listener settles the document', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'gift', control: 'confirm', default: false }] },
			'<form><input type="checkbox" name="gift"></form>',
		)
		try {
			const box = readNativeInput(fixture.host, 'gift')
			box.addEventListener('click', () => fixture.document.submit())
			await userEvent.click(box)
			await waitForDelay()
			expect(fixture.document.status).toBe('settled')
			expect(fixture.document.values.gift).toBe(false)
			expect(box.checked).toBe(false)
		} finally {
			fixture.destroy()
		}
	})

	it('keeps a tick over a fill that repeats the held answer and drops it on a refresh', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'gift', control: 'confirm', default: false }] },
			'<form><input type="checkbox" name="gift"><p></p></form>',
		)
		try {
			const box = readNativeInput(fixture.host, 'gift')
			const paragraph = requireValue(fixture.element.querySelector('p'))
			const refuse = new AbortController()
			box.addEventListener(
				'click',
				() => {
					fixture.document.fill('gift', false)
					paragraph.textContent = 'Not available'
				},
				{ signal: refuse.signal },
			)
			await userEvent.click(box)
			expect(box.checked).toBe(true)
			expect(fixture.document.values.gift).toBe(true)
			fixture.document.fill('gift', false)
			refuse.abort()
			box.addEventListener('click', () => {
				fixture.document.fill('gift', false)
				fixture.binding.refresh()
				paragraph.textContent = 'Still not available'
			})
			await userEvent.click(box)
			expect(box.checked).toBe(false)
			expect(fixture.document.values.gift).toBe(false)
		} finally {
			fixture.destroy()
		}
	})

	it('answers a select after the page removes its chosen option', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'country', control: 'select', open: true, choices: [], default: 'latvia' },
					{ name: 'city', control: 'select', open: true, choices: [], default: 'riga' },
				],
			},
			'<form><select name="country"><option>latvia</option><option>norway</option></select><select name="city"><option>oslo</option><option>riga</option></select></form>',
		)
		const writes = createRecorder<readonly [FormControl]>()
		fixture.binding.emitter.on('write', writes.handler)
		try {
			const [country, city] = fixture.element.querySelectorAll('select')
			requireValue(country).addEventListener('change', () => {
				const chosen = [...requireValue(city).options].find((option) => option.value === 'riga')
				chosen?.remove()
			})
			requireValue(country).focus()
			await userEvent.keyboard('n')
			await waitForDelay()
			expect(fixture.document.values.country).toBe('norway')
			expect(city?.value).toBe('')
			expect(fixture.document.values.city).toBeUndefined()
			expect(writes.calls).toEqual([[city]])
		} finally {
			fixture.destroy()
		}
	})

	it.each([['replaces'], ['removes']])(
		'answers a radio group when the page %s the pick',
		async (change) => {
			const fixture = createNativeFormFixture(
				{ fields: [{ name: 'plan', control: 'select', open: true, choices: [], default: 'a' }] },
				'<form><label>A<input type="radio" name="plan" value="a"></label><label>B<input type="radio" name="plan" value="b"></label></form>',
			)
			try {
				const [first, second] = fixture.element.querySelectorAll('label')
				const fresh = document.createElement('label')
				fresh.innerHTML = 'Sold out<input type="radio" name="plan" value="b">'
				const nodes = change === 'replaces' ? [fresh] : []
				requireValue(second)
					.querySelector('input')
					?.addEventListener('click', () => second?.replaceWith(...nodes))
				await userEvent.click(requireValue(second))
				await waitForDelay()
				expect(second?.isConnected).toBe(false)
				expect(first?.querySelector('input')?.checked).toBe(true)
				fixture.binding.read()
				expect(fixture.document.values.plan).toBe('a')
			} finally {
				fixture.destroy()
			}
		},
	)

	it('ends with no radio when a page listener unticks the pick and writes a message', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'plan', control: 'select', open: true, choices: [], default: 'a' }] },
			'<form><input type="radio" name="plan" value="a"><input type="radio" name="plan" value="b"><p></p></form>',
		)
		try {
			const [first, second] = fixture.element.querySelectorAll('input')
			const paragraph = requireValue(fixture.element.querySelector('p'))
			requireValue(second).addEventListener('input', () => {
				requireValue(second).checked = false
				paragraph.textContent = 'Plan b is sold out'
			})
			await userEvent.click(requireValue(second))
			await waitForDelay()
			expect([first?.checked, second?.checked]).toEqual([false, false])
			expect(fixture.document.values.plan).toBeUndefined()
		} finally {
			fixture.destroy()
		}
	})

	it.each([[false], [true]])(
		'keeps a partial date for correction when its field loses the focus and defer is %s',
		async (defer) => {
			const fixture = createNativeFormFixture(
				{ fields: [{ name: 'due', control: 'date' }] },
				'<form><input type="date" name="due"><button type="button">Help</button><button>Save</button></form>',
			)
			fixture.binding.destroy()
			const binding = createFormBinding(fixture.element, fixture.document, { defer })
			const submissions = createRecorder<readonly [FormSubmission, HTMLElement | undefined]>()
			binding.emitter.on('submit', submissions.handler)
			try {
				const due = readNativeInput(fixture.host, 'due')
				const [help, save] = fixture.element.querySelectorAll('button')
				due.focus()
				await userEvent.keyboard('0412')
				expect(due.validity.badInput).toBe(true)
				await userEvent.click(requireValue(help))
				await waitForDelay()
				expect(due.validity.badInput).toBe(true)
				expect(due.getAttribute('aria-invalid')).toBe('true')
				await userEvent.click(requireValue(save))
				expect(submissions.count).toBe(0)
				expect(document.activeElement).toBe(due)
				await userEvent.keyboard('04122026')
				await userEvent.click(requireValue(save))
				expect(submissions.calls[0]?.[0].values).toEqual({ due: '2026-04-12' })
			} finally {
				binding.destroy()
				fixture.destroy()
			}
		},
	)

	it('keeps what the browser fills beside the focused control and reads a later script', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'holder', control: 'text' },
					{ name: 'number', control: 'text' },
					{ name: 'cvc', control: 'text' },
				],
			},
			'<form><input name="holder" autocomplete="cc-name"><input name="number" autocomplete="cc-number"><input name="cvc" autocomplete="cc-csc"><p></p></form>',
		)
		try {
			const paragraph = requireValue(fixture.element.querySelector('p'))
			fixture.element.addEventListener('input', () => paragraph.classList.toggle('edited'))
			await fillNativeCard(readNativeInput(fixture.host, 'holder'))
			await expect
				.poll(() => fixture.document.values)
				.toEqual({ holder: 'Ada', number: '4111111111111111', cvc: '123' })
			expect(readNativeState(fixture.element)).toEqual(['Ada', '4111111111111111', '123'])
			readNativeInput(fixture.host, 'number').value = '5'
			paragraph.textContent = 'Edited'
			await waitForDelay()
			expect(readNativeInput(fixture.host, 'number').value).toBe('5')
			expect(fixture.document.values.number).toBe('4111111111111111')
			fixture.binding.read()
			expect(fixture.document.values.number).toBe('5')
		} finally {
			fixture.destroy()
		}
	})

	it('ends with the radio that a page listener writes over the picked one', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'plan', control: 'select', open: true, choices: [], default: 'a' }] },
			'<form><input type="radio" name="plan" value="a"><input type="radio" name="plan" value="b"><input type="radio" name="plan" value="c"><p></p></form>',
		)
		try {
			const [first, second, third] = fixture.element.querySelectorAll('input')
			const paragraph = requireValue(fixture.element.querySelector('p'))
			requireValue(second).addEventListener('input', () => {
				requireValue(third).checked = true
				paragraph.textContent = 'Plan b is sold out'
			})
			await userEvent.click(requireValue(second))
			await waitForDelay()
			expect([first?.checked, second?.checked, third?.checked]).toEqual([false, false, true])
			expect(fixture.document.values.plan).toBe('c')
		} finally {
			fixture.destroy()
		}
	})

	it('keeps the reported native error of a required box after a prevented click', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'terms', control: 'confirm' }] },
			'<form><input type="checkbox" name="terms" required><p></p></form>',
		)
		try {
			const box = readNativeInput(fixture.host, 'terms')
			const paragraph = requireValue(fixture.element.querySelector('p'))
			box.addEventListener('click', (event) => {
				event.preventDefault()
				paragraph.textContent = 'Read the terms first'
			})
			fixture.document.touch('terms')
			const feedback = requireValue(fixture.host.querySelector<HTMLElement>('[data-form-feedback]'))
			const message = feedback.textContent
			expect(message).not.toBe('')
			await userEvent.click(box)
			await waitForDelay()
			expect(box.checked).toBe(false)
			expect(feedback.textContent).toBe(message)
			expect(feedback.hidden).toBe(false)
			expect(box.getAttribute('aria-invalid')).toBe('true')
		} finally {
			fixture.destroy()
		}
	})

	it('repaints a locked field over a pick that a page change overtakes', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'plan', control: 'select', open: true, choices: [], default: 'a', locked: true },
				],
			},
			'<form><select name="plan"><option>a</option><option>b</option></select><p></p></form>',
		)
		try {
			const select = requireValue(fixture.element.querySelector('select'))
			const paragraph = requireValue(fixture.element.querySelector('p'))
			const shown = createRecorder<readonly [string]>()
			select.addEventListener('input', () => {
				paragraph.textContent = 'Edited'
			})
			fixture.host.addEventListener('input', () => shown.handler(select.value))
			select.focus()
			await userEvent.keyboard('b')
			await waitForDelay()
			expect(shown.calls).toEqual([['a']])
			expect(select.value).toBe('a')
			expect(fixture.document.values.plan).toBe('a')
		} finally {
			fixture.destroy()
		}
	})

	it('answers a rebuilt option list from the document and reads the next pick', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'plan', control: 'select', open: true, choices: [], default: 'b' }] },
			'<form><select name="plan"><option>a</option><option>b</option></select></form>',
		)
		try {
			const select = requireValue(fixture.element.querySelector('select'))
			select.replaceChildren(new Option('z'), new Option('a'), new Option('b'))
			await waitForDelay()
			expect(select.value).toBe('b')
			select.focus()
			await userEvent.keyboard('a')
			expect(fixture.document.values.plan).toBe('a')
		} finally {
			fixture.destroy()
		}
	})

	it.each<readonly [name: string, act: (select: HTMLSelectElement) => void]>([
		[
			'sorts the list in one call',
			(select) => {
				select.append(...[...select.options].sort((a, b) => a.text.localeCompare(b.text)))
			},
		],
		[
			'moves the options of the list one at a time',
			(select) => {
				for (const option of [...select.options].reverse()) select.append(option)
			},
		],
		[
			'replaces the list by its own options and one more',
			(select) => select.replaceChildren(...select.options, new Option('tromso')),
		],
		[
			'moves the options of the list into a group',
			(select) => {
				const group = document.createElement('optgroup')
				group.append(...select.options)
				select.append(group)
			},
		],
	])('answers a select, with and without an answer, when a page %s', async (_name, act) => {
		const list =
			'<option>riga</option><option>oslo</option><option>bergen</option><option>aarhus</option>'
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'from', control: 'select', open: true, choices: [], default: 'bergen' },
					{ name: 'to', control: 'select', open: true, choices: [] },
					{ name: 'note', control: 'text' },
				],
			},
			`<form><select name="from">${list}</select><select name="to">${list}</select><input name="note"></form>`,
		)
		try {
			const lists = [...fixture.element.querySelectorAll('select')]
			const [from, to] = lists
			for (const select of lists) act(select)
			await waitForDelay()
			expect([from?.value, to?.selectedIndex]).toEqual(['bergen', -1])
			await userEvent.click(readNativeInput(fixture.host, 'note'))
			await userEvent.keyboard('Quay')
			expect(fixture.document.values).toEqual({ from: 'bergen', to: undefined, note: 'Quay' })
		} finally {
			fixture.destroy()
		}
	})

	it.each<readonly [name: string, act: (select: HTMLSelectElement) => void]>([
		['drops its groups', (select) => select.replaceChildren(...select.options)],
		[
			'builds its groups again',
			(select) => {
				const options = [...select.options].reverse()
				select.replaceChildren(
					...options.map((option) => {
						const group = document.createElement('optgroup')
						group.append(option)
						return group
					}),
				)
			},
		],
		[
			'replaces one group by its options',
			(select) => {
				const group = requireValue(select.querySelector('optgroup'))
				group.replaceWith(...group.children)
			},
		],
	])('answers a select of groups when a page %s', async (_name, act) => {
		const fixture = createNativeFormFixture(
			{
				fields: [{ name: 'from', control: 'select', open: true, choices: [], default: 'bergen' }],
			},
			'<form><select name="from"><optgroup label="Norway"><option>bergen</option><option>oslo</option></optgroup><optgroup label="Latvia"><option>riga</option></optgroup></select></form>',
		)
		try {
			const select = requireValue(fixture.element.querySelector('select'))
			act(select)
			await waitForDelay()
			expect(select.value).toBe('bergen')
			fixture.binding.read()
			expect(fixture.document.values.from).toBe('bergen')
		} finally {
			fixture.destroy()
		}
	})

	it('keeps a pick beside an earlier option that a page listener removes', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'plan', control: 'select', open: true, choices: [] }] },
			'<form><select name="plan"><option value="">Choose</option><option>a</option><option>b</option></select></form>',
		)
		try {
			const select = requireValue(fixture.element.querySelector('select'))
			select.addEventListener('input', () => select.querySelector('[value=""]')?.remove())
			select.focus()
			await userEvent.keyboard('b')
			await waitForDelay()
			expect(select.value).toBe('b')
			expect(fixture.document.values.plan).toBe('b')
		} finally {
			fixture.destroy()
		}
	})

	it('answers a box that joins its group and leaves the pick beside a radio that joins', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{
						name: 'topics',
						control: 'checkbox',
						choices: [
							{ value: 'a', label: 'A' },
							{ value: 'c', label: 'C' },
						],
						default: ['c'],
					},
					{ name: 'plan', control: 'select', open: true, choices: [], default: 'c' },
				],
			},
			'<form><input type="checkbox" name="topics" value="a"><input type="radio" name="plan" value="a"></form>',
		)
		try {
			const [box, radio] = fixture.element.querySelectorAll('input')
			const more = document.createElement('input')
			Object.assign(more, { type: 'checkbox', name: 'topics', value: 'c' })
			const other = document.createElement('input')
			Object.assign(other, { type: 'radio', name: 'plan', value: 'c' })
			requireValue(box).addEventListener('click', () => box?.after(more))
			requireValue(radio).addEventListener('click', () => radio?.after(other))
			await userEvent.click(requireValue(box))
			await userEvent.click(requireValue(radio))
			await waitForDelay()
			expect([box?.checked, more.checked]).toEqual([true, true])
			expect([radio?.checked, other.checked]).toEqual([true, false])
			expect(fixture.document.values).toEqual({ topics: ['a', 'c'], plan: 'a' })
		} finally {
			fixture.destroy()
		}
	})

	it('keeps a refused pick, reads the next field, and refuses a submit until the pick changes', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'files', control: 'file', multiple: true },
					{ name: 'name', control: 'text' },
				],
			},
			'<form><input type="file" name="files" multiple><input name="name"><p></p></form>',
		)
		const errors = createRecorder<readonly [unknown]>()
		const submissions = createRecorder<readonly [FormSubmission, HTMLElement | undefined]>()
		fixture.binding.emitter.on('error', errors.handler)
		fixture.binding.emitter.on('submit', submissions.handler)
		try {
			const files = readNativeInput(fixture.host, 'files')
			const name = readNativeInput(fixture.host, 'name')
			const paragraph = requireValue(fixture.element.querySelector('p'))
			await userEvent.upload(
				files,
				Array.from({ length: 1025 }, () => 'package.json'),
			)
			const refused = errors.count
			expect(refused).toBeGreaterThan(0)
			paragraph.textContent = 'Edited'
			await waitForDelay()
			expect(files.files).toHaveLength(1025)

			await userEvent.click(name)
			await userEvent.keyboard('Ada')
			await userEvent.tab()
			expect(fixture.document.values.name).toBe('Ada')
			expect(fixture.document.touched.has('name')).toBe(true)
			expect(name.value).toBe('Ada')
			expect(files.files).toHaveLength(1025)
			expect(errors.count).toBe(refused)

			fixture.element.requestSubmit()
			expect(submissions.count).toBe(0)
			expect(fixture.document.pending).toBeUndefined()
			expect(errors.count).toBe(refused + 1)
			expect(errors.calls.at(-1)).toStrictEqual(errors.calls[0])
			expect(() => fixture.binding.read()).toThrow(FormBindingError)
			expect(files.files).toHaveLength(1025)

			await userEvent.upload(files, ['package.json'])
			fixture.element.requestSubmit()
			expect(submissions.calls[0]?.[0].values).toEqual({ files: ['package.json'], name: 'Ada' })
		} finally {
			fixture.destroy()
		}
	})

	it('empties a refused pick when the document fills the field, clears, or refreshes', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'files', control: 'file', multiple: true }] },
			'<form><input type="file" name="files" multiple></form>',
		)
		try {
			const files = readNativeInput(fixture.host, 'files')
			const excess = Array.from({ length: 1025 }, () => 'package.json')
			await userEvent.upload(files, excess)
			fixture.document.fill('files', ['saved.pdf'])
			expect(files.files).toHaveLength(0)
			await userEvent.upload(files, excess)
			fixture.document.clear()
			expect(files.files).toHaveLength(0)
			await userEvent.upload(files, excess)
			fixture.binding.refresh()
			expect(files.files).toHaveLength(0)
		} finally {
			fixture.destroy()
		}
	})

	it('answers a control that replaces one with unreadable text', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'count', control: 'number', default: 3 }] },
			'<form><input type="number" name="count"></form>',
		)
		try {
			const input = readNativeInput(fixture.host, 'count')
			input.select()
			await userEvent.keyboard('-')
			expect(input.validity.badInput).toBe(true)
			const replacement = document.createElement('input')
			replacement.type = 'number'
			replacement.name = 'count'
			replacement.value = '9'
			input.replaceWith(replacement)
			await waitForDelay()
			expect(replacement.value).toBe('3')
		} finally {
			fixture.destroy()
		}
	})

	it('keeps a tick when a page listener shows and focuses the next field', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'gift', control: 'confirm' },
					{ name: 'note', control: 'text' },
				],
			},
			'<form><input type="checkbox" name="gift"><input name="note" hidden></form>',
		)
		try {
			const box = readNativeInput(fixture.host, 'gift')
			const note = readNativeInput(fixture.host, 'note')
			box.addEventListener('click', () => {
				note.hidden = !box.checked
				note.focus()
			})
			await userEvent.click(box)
			await waitForDelay()
			expect(document.activeElement).toBe(note)
			expect(box.checked).toBe(true)
			expect(fixture.document.values.gift).toBe(true)
		} finally {
			fixture.destroy()
		}
	})

	it('answers a prevented click with the earlier choice and reads the next click', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'gift', control: 'confirm', default: false }] },
			'<form><input type="checkbox" name="gift"><p></p></form>',
		)
		try {
			const box = readNativeInput(fixture.host, 'gift')
			const paragraph = requireValue(fixture.element.querySelector('p'))
			box.addEventListener(
				'click',
				(event) => {
					event.preventDefault()
					paragraph.textContent = 'Choose a wrapping first'
				},
				{ once: true },
			)
			await userEvent.click(box)
			await waitForDelay()
			expect(box.checked).toBe(false)
			expect(fixture.document.values.gift).toBe(false)
			await userEvent.click(box)
			expect(box.checked).toBe(true)
			expect(fixture.document.values.gift).toBe(true)
		} finally {
			fixture.destroy()
		}
	})

	it('keeps a tick of a box that a prevented press leaves without the focus', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'gift', control: 'confirm' }] },
			'<form><input type="checkbox" name="gift"><p></p></form>',
		)
		const focused = createRecorder<readonly [boolean]>()
		try {
			const box = readNativeInput(fixture.host, 'gift')
			const paragraph = requireValue(fixture.element.querySelector('p'))
			box.addEventListener('mousedown', (event) => event.preventDefault())
			box.addEventListener('click', () => {
				focused.handler(document.activeElement === box)
				paragraph.textContent = 'Edited'
			})
			await userEvent.click(box)
			await waitForDelay()
			expect(focused.calls).toEqual([[false]])
			expect(box.checked).toBe(true)
			expect(fixture.document.values.gift).toBe(true)
		} finally {
			fixture.destroy()
		}
	})

	it('keeps a date that a person picks through the picker of a button', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'due', control: 'date', default: '2026-04-12' }] },
			'<form><input type="date" name="due"><button type="button">Pick</button><p></p></form>',
		)
		const inputs = createRecorder<readonly [trusted: boolean, focus: Element | null]>()
		try {
			const due = readNativeInput(fixture.host, 'due')
			const button = requireValue(fixture.element.querySelector('button'))
			const paragraph = requireValue(fixture.element.querySelector('p'))
			button.addEventListener('click', () => due.showPicker())
			due.addEventListener('input', (event) => {
				inputs.handler(event.isTrusted, document.activeElement)
				paragraph.textContent = 'Edited'
			})
			await userEvent.click(button)
			// The picker opens in a later task and reports no event, so each key repeats until it lands.
			await expect
				.poll(async () => {
					await userEvent.keyboard('{ArrowLeft}')
					return inputs.count
				})
				.toBeGreaterThan(0)
			await userEvent.keyboard('{Enter}')
			await waitForDelay()
			expect(inputs.calls[0]).toEqual([true, button])
			expect(due.value).not.toBe('2026-04-12')
			expect(fixture.document.values.due).toBe(due.value)
		} finally {
			fixture.destroy()
		}
	})

	it.each<readonly [event: string, act: (fixture: NativeFormFixture) => void]>([
		['a preparation', (fixture) => fixture.document.prepare()],
		[
			'a refused save',
			(fixture) => {
				fixture.document.prepare()
				fixture.document.invalidate('note', 'Unknown note')
				fixture.document.abort(requireValue(fixture.document.pending))
			},
		],
		[
			'an accepted save',
			(fixture) => {
				fixture.document.prepare()
				fixture.document.accept(requireValue(fixture.document.pending))
			},
		],
		['a fill of another field', (fixture) => fixture.document.fill('note', 'Harbor')],
		['a page change', (fixture) => fixture.element.append('Edited')],
	])('keeps a partial date through %s and drops it on its own fill', async (_event, act) => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'due', control: 'date' },
					{ name: 'note', control: 'text' },
				],
			},
			'<form><input type="date" name="due"><input name="note"></form>',
		)
		try {
			const due = readNativeInput(fixture.host, 'due')
			const note = readNativeInput(fixture.host, 'note')
			due.focus()
			await userEvent.keyboard('0412')
			act(fixture)
			await waitForDelay()
			expect(due.validity.badInput).toBe(true)
			note.focus()
			await waitForDelay()
			expect(due.validity.badInput).toBe(true)
			expect(due.getAttribute('aria-invalid')).toBe('true')
			due.focus()
			await userEvent.keyboard('04122026')
			expect(fixture.document.values.due).toBe('2026-04-12')
			await userEvent.keyboard('{Backspace}')
			fixture.document.fill('due', '2026-05-01')
			expect(due.value).toBe('2026-05-01')
		} finally {
			fixture.destroy()
		}
	})

	it('submits a tick whose input and change events the page stops', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'gift', control: 'confirm', default: false }] },
			'<form><input type="checkbox" name="gift"><button>Save</button><p></p></form>',
		)
		const submissions = createRecorder<readonly [FormSubmission, HTMLElement | undefined]>()
		fixture.binding.emitter.on('submit', submissions.handler)
		try {
			const box = readNativeInput(fixture.host, 'gift')
			const paragraph = requireValue(fixture.element.querySelector('p'))
			for (const type of ['input', 'change']) {
				box.addEventListener(type, (event) => {
					event.stopPropagation()
					paragraph.textContent = type
				})
			}
			await userEvent.click(box)
			await userEvent.click(requireValue(fixture.element.querySelector('button')))
			expect(box.checked).toBe(true)
			expect(submissions.calls[0]?.[0].values).toEqual({ gift: true })
		} finally {
			fixture.destroy()
		}
	})

	it('writes over the unread edit of a filled field alone and over every edit on a clear', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'gift', control: 'confirm', default: false },
					{ name: 'note', control: 'text', default: 'Saved' },
				],
			},
			'<form><input type="checkbox" name="gift"><input name="note"></form>',
		)
		try {
			const box = readNativeInput(fixture.host, 'gift')
			const note = readNativeInput(fixture.host, 'note')
			box.checked = true
			note.value = 'Unread'
			fixture.document.fill('note', 'Port')
			expect([box.checked, note.value]).toEqual([true, 'Port'])
			fixture.binding.read()
			expect(fixture.document.values).toEqual({ gift: true, note: 'Port' })
			box.checked = false
			note.value = 'Unread'
			fixture.document.clear()
			expect([box.checked, note.value]).toEqual([false, 'Saved'])
			box.checked = true
			note.value = 'Unread'
			fixture.binding.refresh()
			expect([box.checked, note.value]).toEqual([false, 'Saved'])
		} finally {
			fixture.destroy()
		}
	})

	it.each<readonly [when: string, listen: (event: Event, fill: () => void) => void]>([
		['directly', (_event, fill) => fill()],
		['after a settled promise', (_event, fill) => void Promise.resolve().then(fill)],
		[
			'and stops the event',
			(event, fill) => {
				event.stopPropagation()
				fill()
			},
		],
	])('submits the radio and the box that a prevented click fills %s', async (_when, listen) => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'plan', control: 'select', open: true, choices: [], default: 'a' },
					{ name: 'gift', control: 'confirm', default: false },
				],
			},
			'<form><input type="radio" name="plan" value="a"><input type="radio" name="plan" value="b"><input type="checkbox" name="gift"><button>Save</button></form>',
		)
		const submissions = createRecorder<readonly [FormSubmission, HTMLElement | undefined]>()
		fixture.binding.emitter.on('submit', submissions.handler)
		try {
			const [first, second, box] = fixture.element.querySelectorAll('input')
			requireValue(second).addEventListener('click', (event) => {
				event.preventDefault()
				listen(event, () => fixture.document.fill('plan', 'b'))
			})
			requireValue(box).addEventListener('click', (event) => {
				event.preventDefault()
				listen(event, () => fixture.document.fill('gift', true))
			})
			await userEvent.click(requireValue(second))
			await userEvent.click(requireValue(box))
			await waitForDelay()
			expect([first?.checked, second?.checked, box?.checked]).toEqual([false, true, true])
			await userEvent.click(requireValue(fixture.element.querySelector('button')))
			expect(submissions.calls[0]?.[0].values).toEqual({ plan: 'b', gift: true })
		} finally {
			fixture.destroy()
		}
	})

	it.each<
		readonly [
			write: string,
			act: (fixture: NativeFormFixture) => void,
			shown: number,
			answer: string,
		]
	>([
		['clear', (fixture) => fixture.document.clear(), 1, 'a'],
		['refresh', (fixture) => fixture.binding.refresh(), 0, 'b'],
	])(
		'answers a radio group after a %s in a prevented click',
		async (_write, act, shown, answer) => {
			const fixture = createNativeFormFixture(
				{ fields: [{ name: 'plan', control: 'select', open: true, choices: [], default: 'a' }] },
				'<form><input type="radio" name="plan" value="a"><input type="radio" name="plan" value="b"><input type="radio" name="plan" value="c"></form>',
			)
			try {
				const radios = [...fixture.element.querySelectorAll('input')]
				fixture.document.fill('plan', 'b')
				// The browser restores this pick after the prevented click.
				requireValue(radios.at(shown)).checked = true
				requireValue(radios.at(2)).addEventListener('click', (event) => {
					event.preventDefault()
					act(fixture)
				})
				await userEvent.click(requireValue(radios.at(2)))
				await waitForDelay()
				expect(radios.filter((radio) => radio.checked).map((radio) => radio.value)).toEqual([
					answer,
				])
			} finally {
				fixture.destroy()
			}
		},
	)

	it('keeps each refused choice out of the answers when the prevented click writes another field', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'plan', control: 'select', open: true, choices: [], default: 'a' },
					{ name: 'gift', control: 'confirm', default: false },
					{ name: 'terms', control: 'confirm', default: true },
					{ name: 'note', control: 'text' },
				],
			},
			'<form><input type="radio" name="plan" value="a"><input type="radio" name="plan" value="b"><input type="checkbox" name="gift"><input type="checkbox" name="terms"><input name="note"></form>',
		)
		try {
			const note = readNativeInput(fixture.host, 'note')
			const choices = [...fixture.element.querySelectorAll<HTMLInputElement>('input[type]')]
			for (const choice of choices.slice(1)) {
				choice.addEventListener('click', (event) => {
					event.preventDefault()
					note.value += 'Refused. '
					note.dispatchEvent(new Event('input', { bubbles: true }))
				})
				await userEvent.click(choice)
				await waitForDelay()
			}
			expect(choices.map((choice) => choice.checked)).toEqual([true, false, false, true])
			fixture.binding.read()
			expect(fixture.document.values).toEqual({
				plan: 'a',
				gift: false,
				terms: true,
				note: 'Refused. Refused. Refused. ',
			})
		} finally {
			fixture.destroy()
		}
	})

	it('keeps an unread tick through a prevented click that fills nothing', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'gift', control: 'confirm', default: false }] },
			'<form><input type="checkbox" name="gift"></form>',
		)
		try {
			const box = readNativeInput(fixture.host, 'gift')
			box.checked = true
			box.addEventListener('click', (event) => event.preventDefault())
			await userEvent.click(box)
			await waitForDelay()
			expect(box.checked).toBe(true)
			fixture.binding.read()
			expect(fixture.document.values.gift).toBe(true)
		} finally {
			fixture.destroy()
		}
	})

	it('drops the message that asks for a file when a read refuses the pick', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'files', control: 'file', multiple: true },
					{ name: 'name', control: 'text' },
				],
			},
			'<form><input type="file" name="files" multiple required><input name="name"></form>',
		)
		try {
			const files = readNativeInput(fixture.host, 'files')
			fixture.element.requestSubmit()
			const feedback = requireValue(
				fixture.host.querySelector<HTMLElement>('[data-form-feedback="files"]'),
			)
			expect(feedback.textContent).not.toBe('')
			expect(files.getAttribute('aria-invalid')).toBe('true')
			await userEvent.upload(
				files,
				Array.from({ length: 1025 }, () => 'package.json'),
			)
			expect(files.files).toHaveLength(1025)
			expect(feedback.textContent).toBe('')
			expect(files.validationMessage).toBe('')
			expect(files.hasAttribute('aria-invalid')).toBe(false)
			await userEvent.click(readNativeInput(fixture.host, 'name'))
			await userEvent.keyboard('Ada')
			expect(files.files).toHaveLength(1025)
			expect(feedback.textContent).toBe('')
		} finally {
			fixture.destroy()
		}
	})

	it.each<readonly [name: string, rule: FieldRule]>([
		['minimum', { minimum: 1 }],
		['custom', { custom: (value) => (isArray(value) && value.length > 0) || 'Attach a photo' }],
	])('drops the %s rule that asks for a file when a read refuses the pick', async (_name, rule) => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'files', control: 'file', multiple: true, rule }] },
			'<form><input type="file" name="files" multiple></form>',
		)
		try {
			const files = readNativeInput(fixture.host, 'files')
			fixture.element.requestSubmit()
			const feedback = requireValue(
				fixture.host.querySelector<HTMLElement>('[data-form-feedback="files"]'),
			)
			expect(feedback.textContent).not.toBe('')
			await userEvent.upload(
				files,
				Array.from({ length: 1025 }, () => 'package.json'),
			)
			expect(files.files).toHaveLength(1025)
			expect([feedback.textContent, files.validationMessage]).toEqual(['', ''])
			expect(files.hasAttribute('aria-invalid')).toBe(false)
			fixture.document.invalidate('files', 'Pick fewer files')
			expect(feedback.textContent).toBe('Pick fewer files')
		} finally {
			fixture.destroy()
		}
	})

	it('keeps the reset of a later field that a fill listener writes during a read', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'country', control: 'select', open: true, choices: [], default: 'latvia' },
					{ name: 'city', control: 'select', open: true, choices: [], default: 'riga' },
				],
			},
			'<form><select name="country"><option>latvia</option><option>norway</option></select><select name="city"><option>riga</option><option>oslo</option></select></form>',
		)
		try {
			const [country, city] = fixture.element.querySelectorAll('select')
			fixture.document.emitter.on('fill', (name) => {
				if (name === 'country') fixture.document.fill('city', undefined)
			})
			requireValue(country).focus()
			await userEvent.keyboard('n')
			await waitForDelay()
			expect(fixture.document.values).toEqual({ country: 'norway' })
			expect(city?.value).toBe('')
			requireValue(city).focus()
			await userEvent.keyboard('o')
			expect(fixture.document.values).toEqual({ country: 'norway', city: 'oslo' })
		} finally {
			fixture.destroy()
		}
	})

	it('answers a select whose options arrive after its document answer', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'city', control: 'select', open: true, choices: [], default: 'riga' }] },
			'<form><select name="city"><option>oslo</option></select></form>',
		)
		try {
			const select = requireValue(fixture.element.querySelector('select'))
			expect(select.selectedIndex).toBe(-1)
			select.append(new Option('riga'))
			await waitForDelay()
			expect(select.value).toBe('riga')
			fixture.binding.read()
			expect(fixture.document.values.city).toBe('riga')
		} finally {
			fixture.destroy()
		}
	})

	it('keeps a pick of a radio that joined beside an earlier unread pick', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'plan', control: 'select', open: true, choices: [] }] },
			'<form><input type="radio" name="plan" value="a"><p></p></form>',
		)
		try {
			const first = readNativeInput(fixture.host, 'plan')
			const paragraph = requireValue(fixture.element.querySelector('p'))
			const more = document.createElement('input')
			Object.assign(more, { type: 'radio', name: 'plan', value: 'b' })
			for (const type of ['input', 'change'])
				fixture.element.addEventListener(type, (event) => event.stopPropagation())
			first.addEventListener('click', () => first.after(more))
			more.addEventListener('click', () => {
				paragraph.textContent = 'Edited'
			})
			await userEvent.click(first)
			await userEvent.click(more)
			await waitForDelay()
			expect([first.checked, more.checked]).toEqual([false, true])
			expect(fixture.document.values.plan).toBeUndefined()
			fixture.binding.read()
			expect(fixture.document.values.plan).toBe('b')
		} finally {
			fixture.destroy()
		}
	})

	it('answers a radio group that a checked radio joins', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'plan', control: 'select', open: true, choices: [], default: 'a' }] },
			'<form><input type="radio" name="plan" value="a"></form>',
		)
		try {
			const first = readNativeInput(fixture.host, 'plan')
			first.insertAdjacentHTML('afterend', '<input type="radio" name="plan" value="b" checked>')
			expect(first.checked).toBe(false)
			await waitForDelay()
			expect(first.checked).toBe(true)
			fixture.binding.read()
			expect(fixture.document.values.plan).toBe('a')
		} finally {
			fixture.destroy()
		}
	})

	it('replaces unreadable numeric text with the document answer on explicit refresh', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'count', control: 'number' }] },
			'<form><input type="number" name="count"></form>',
		)
		try {
			const input = readNativeInput(fixture.host, 'count')
			await userEvent.click(input)
			await userEvent.keyboard('-')
			expect(input.validity.badInput).toBe(true)
			fixture.binding.refresh()
			expect(input.validity.badInput).toBe(false)
			expect(input.value).toBe('')
			expect(fixture.document.values.count).toBeUndefined()
		} finally {
			fixture.destroy()
		}
	})

	it('keeps typed numeric text while its parsed number equals the answer', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'price', control: 'number', default: 1.5 },
					{ name: 'note', control: 'text' },
				],
			},
			'<form><input type="number" name="price" step="0.01"><input name="note"></form>',
		)
		const writes = createRecorder<readonly [string]>()
		fixture.binding.emitter.on('write', (control) => {
			if (control.name === 'price') writes.handler(control.value)
		})
		try {
			const input = readNativeInput(fixture.host, 'price')
			expect(input.value).toBe('1.5')
			await userEvent.fill(input, '1.50')
			expect(input.value).toBe('1.50')
			expect(fixture.document.values.price).toBe(1.5)
			await userEvent.tab()
			expect(fixture.document.touched.has('price')).toBe(true)
			expect(input.value).toBe('1.50')
			fixture.document.fill('note', 'Harbor')
			fixture.binding.refresh()
			fixture.document.clear()
			expect(input.value).toBe('1.50')
			expect(writes.calls).toEqual([])
			fixture.document.fill('price', 1.25)
			expect(input.value).toBe('1.25')
			expect(writes.calls).toEqual([['1.25']])
			fixture.document.fill('price', undefined)
			expect(input.value).toBe('')
		} finally {
			fixture.destroy()
		}
	})

	it('reveals an unreachable refused field through the host hook before focusing it', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'hidden', control: 'text', rule: { required: true } },
					{ name: 'missing', control: 'text', rule: { required: true } },
					{ name: 'visible', control: 'text', rule: { required: true } },
				],
			},
			'<form><div hidden><input name="hidden"></div><input name="visible"></form>',
		)
		fixture.binding.destroy()
		const reveals = createRecorder<readonly [string, boolean]>()
		const pane = requireValue(fixture.element.querySelector('div'))
		const binding = createFormBinding(fixture.element, fixture.document, {
			reveal: (name) => {
				reveals.handler(name, document.activeElement?.getAttribute('name') === name)
				if (name === 'hidden') pane.hidden = false
				if (name === 'missing')
					fixture.element.insertAdjacentHTML('afterbegin', '<input name="missing">')
			},
		})
		try {
			editNativeAnswer(fixture.host, 'visible', 'Shown')
			fixture.element.requestSubmit()
			expect(reveals.calls).toEqual([['hidden', false]])
			expect(document.activeElement).toBe(readNativeInput(fixture.host, 'hidden'))
			expect(readNativeInput(fixture.host, 'hidden').getAttribute('aria-invalid')).toBe('true')

			editNativeAnswer(fixture.host, 'hidden', 'Shown')
			readNativeInput(fixture.host, 'visible').focus()
			fixture.element.requestSubmit()
			expect(reveals.calls).toEqual([
				['hidden', false],
				['missing', false],
			])
			const missing = readNativeInput(fixture.host, 'missing')
			expect(document.activeElement).toBe(missing)
			expect(missing.required).toBe(true)
			expect(fixture.document.pending).toBeUndefined()
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('focuses a reachable refused field without calling the host hook', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'hidden', control: 'text', rule: { required: true } },
					{ name: 'visible', control: 'text', rule: { required: true } },
				],
			},
			'<form><div hidden><input name="hidden"></div><input name="visible"></form>',
		)
		fixture.binding.destroy()
		const reveals = createRecorder<readonly [string]>()
		const binding = createFormBinding(fixture.element, fixture.document, {
			reveal: reveals.handler,
		})
		try {
			fixture.element.requestSubmit()
			expect(reveals.calls).toEqual([])
			expect(document.activeElement).toBe(readNativeInput(fixture.host, 'visible'))
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('moves past a refused field the host hook leaves unreachable', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'first', control: 'text', rule: { required: true } },
					{ name: 'second', control: 'text', rule: { required: true } },
				],
			},
			'<form><div hidden><input name="first"></div><div hidden><input name="second"></div></form>',
		)
		fixture.binding.destroy()
		const reveals = createRecorder<readonly [string]>()
		const panes = fixture.element.querySelectorAll('div')
		const binding = createFormBinding(fixture.element, fixture.document, {
			reveal: (name) => {
				reveals.handler(name)
				if (name === 'second') requireValue(panes[1]).hidden = false
			},
		})
		try {
			fixture.element.requestSubmit()
			expect(reveals.calls).toEqual([['first'], ['second']])
			expect(document.activeElement).toBe(readNativeInput(fixture.host, 'second'))
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('calls the host hook once for a refused field that fails several rules', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'contact', control: 'text', rule: { email: true, minimum: 10 } }] },
			'<form><button>Save</button></form>',
		)
		fixture.binding.destroy()
		const reveals = createRecorder<readonly [string]>()
		const binding = createFormBinding(fixture.element, fixture.document, {
			reveal: reveals.handler,
		})
		try {
			// With no mounted control, native validity passes and preparation reports both rules.
			fixture.document.fill('contact', 'ab')
			fixture.element.requestSubmit()
			expect(fixture.document.errors.map((error) => error.field)).toEqual(['contact', 'contact'])
			expect(fixture.document.pending).toBeUndefined()
			expect(reveals.calls).toEqual([['contact']])
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('reports a throwing host hook and focuses nothing', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'hidden', control: 'text', rule: { required: true } }] },
			'<form><div hidden><input name="hidden"></div><button>Save</button></form>',
		)
		fixture.binding.destroy()
		const errors = createRecorder<readonly [unknown]>()
		const failure = new Error('Reveal failed')
		const save = requireValue(fixture.element.querySelector('button'))
		const binding = createFormBinding(fixture.element, fixture.document, {
			reveal: () => {
				throw failure
			},
			on: { error: errors.handler },
		})
		try {
			save.focus()
			fixture.element.requestSubmit()
			expect(errors.calls).toEqual([[failure]])
			expect(document.activeElement).toBe(save)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})
	it('keeps a disabled fieldsets first legend enabled and reapplies native exclusion after clear', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'legend', control: 'text' },
					{ name: 'body', control: 'text' },
				],
			},
			'<form><fieldset disabled><legend><input name="legend"></legend><input name="body"></fieldset></form>',
		)
		try {
			expect(fixture.document.disabled).toEqual(new Set(['body']))
			fixture.document.clear()
			expect(fixture.document.disabled).toEqual(new Set(['body']))
		} finally {
			fixture.destroy()
		}
	})

	it('refuses a locked checkbox click while retaining logical participation', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'confirm', control: 'confirm', default: true, locked: true }] },
			'<form><input name="confirm" type="checkbox"></form>',
		)
		try {
			const input = readNativeInput(fixture.host, 'confirm')
			await userEvent.click(input)
			expect(input.checked).toBe(true)
			expect(input.disabled).toBe(false)
			expect(fixture.document.values.confirm).toBe(true)
			fixture.element.requestSubmit()
			expect(fixture.document.pending?.values.confirm).toBe(true)
		} finally {
			fixture.destroy()
		}
	})
	it('skips unreachable invalid controls and focuses the next eligible field', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'hidden', control: 'text', rule: { required: true } },
					{ name: 'visible', control: 'text', rule: { required: true } },
				],
			},
			'<form><div inert><input name="hidden"></div><input name="visible"></form>',
		)
		try {
			fixture.element.requestSubmit()
			expect(document.activeElement).toBe(readNativeInput(fixture.host, 'visible'))
		} finally {
			fixture.destroy()
		}
	})
	it('projects absence safely for prototype-shaped field names', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'toString', control: 'text' }] },
			'<form><input name="toString"></form>',
		)
		try {
			expect(readNativeInput(fixture.host, 'toString').value).toBe('')
			editNativeAnswer(fixture.host, 'toString', 'Answer')
			expect(Object.hasOwn(fixture.document.values, 'toString')).toBe(true)
			expect(fixture.document.values['toString']).toBe('Answer')
		} finally {
			fixture.destroy()
		}
	})

	it('restores attributes when a control changes names or leaves the schema', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'required', control: 'text', locked: true, rule: { required: true } },
					{ name: 'optional', control: 'text' },
				],
			},
			'<form><input name="required"></form>',
		)
		try {
			const input = readNativeInput(fixture.host, 'required')
			expect(input.readOnly).toBe(true)
			expect(input.required).toBe(true)
			input.name = 'optional'
			await waitForDelay()
			expect(input.readOnly).toBe(false)
			expect(input.required).toBe(false)
			input.name = 'unknown'
			await waitForDelay()
			expect(input.hasAttribute('aria-invalid')).toBe(false)
			expect(fixture.document.values).toEqual({})
		} finally {
			fixture.destroy()
		}
	})
	it('releases resources and native exclusion after initialization fails during projection', () => {
		const fails = new ValidationGate()
		const model = createForm({
			fields: [
				{ name: 'disabled', control: 'text' },
				{
					name: 'other',
					control: 'text',
					rule: {
						custom: () => {
							if (fails.active) throw new Error('validation failed')
							return true
						},
					},
				},
			],
		})
		const element = document.createElement('form')
		element.innerHTML = '<input name="disabled" disabled><input name="other">'
		fails.active = true
		try {
			expect(() => createFormBinding(element, model)).toThrow(FormBindingError)
			expect(model.emitter.count()).toBe(0)
			expect(model.disabled.size).toBe(0)
			expect(element.noValidate).toBe(false)
			expect(element.querySelector('[data-form-feedback]')).toBeNull()
		} finally {
			fails.active = false
			model.destroy()
		}
	})

	it('announces final state for unmounted fields and avoids recursive refresh notifications', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'missing', control: 'text' },
					{ name: 'range', control: 'number' },
				],
			},
			'<form><input name="range" type="range"></form>',
		)
		const renders = createRecorder<readonly []>()
		fixture.binding.emitter.on('render', renders.handler)
		fixture.binding.emitter.on('render', () => fixture.binding.refresh())
		try {
			fixture.document.fill('missing', 'answer')
			await waitForDelay()
			expect(renders.count).toBe(1)
		} finally {
			fixture.destroy()
		}
	})

	it('keeps native constraints independent from core errors and preserves authored metadata', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'count', control: 'number', rule: { minimum: 2, maximum: 8, step: 2 } }] },
			'<form><input name="count" type="number" min="4"><button>Save</button></form>',
		)
		const input = readNativeInput(fixture.host, 'count')
		try {
			expect(input.min).toBe('4')
			expect(input.max).toBe('8')
			expect(input.step).toBe('2')
			editNativeAnswer(fixture.host, 'count', '2')
			expect(fixture.document.valid).toBe(true)
			fixture.element.requestSubmit()
			expect(fixture.document.pending).toBeUndefined()
			expect(input.validity.rangeUnderflow).toBe(true)
			editNativeAnswer(fixture.host, 'count', '4')
			expect(input.validity.valid).toBe(true)
			fixture.element.requestSubmit()
			expect(fixture.document.pending?.values.count).toBe(4)
		} finally {
			fixture.destroy()
		}
		expect(input.min).toBe('4')
		expect(input.hasAttribute('max')).toBe(false)
		expect(input.hasAttribute('step')).toBe(false)
	})
	it('retains numeric bad input as a native error instead of accepting absence', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'count', control: 'number' }] },
			'<form><label>Count<input type="number" name="count"></label><button>Save</button></form>',
		)
		try {
			const input = readNativeInput(fixture.host, 'count')
			await userEvent.click(input)
			await userEvent.keyboard('-')
			expect(input.validity.badInput).toBe(true)
			fixture.element.requestSubmit()
			expect(fixture.document.pending).toBeUndefined()
			expect(input.getAttribute('aria-invalid')).toBe('true')
			expect(fixture.document.values.count).toBeUndefined()
			await userEvent.fill(input, '12')
			expect(input.validity.valid).toBe(true)
			fixture.element.requestSubmit()
			expect(fixture.document.pending?.values.count).toBe(12)
		} finally {
			fixture.destroy()
		}
	})

	it('withholds dispatching a receipt consumed during the core prepare notification', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text' }] },
			'<form><input name="name"></form>',
		)
		const submissions = createRecorder<readonly [FormSubmission, HTMLElement | undefined]>()
		fixture.binding.emitter.on('submit', submissions.handler)
		fixture.document.emitter.once('prepare', (receipt) => fixture.document.abort(receipt))
		try {
			fixture.element.requestSubmit()
			expect(submissions.count).toBe(0)
			expect(fixture.document.pending).toBeUndefined()
			expect(fixture.element.getAttribute('aria-busy')).toBe('false')
		} finally {
			fixture.destroy()
		}
	})

	it('preflights a whole read and reports dynamic shape failures through the domain event', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'name', control: 'text', default: 'A' },
					{ name: 'choice', control: 'select', choices: [{ value: 'a', label: 'A' }] },
				],
			},
			'<form><input name="name"><select name="choice"><option>a</option><option>bad</option></select></form>',
		)
		try {
			readNativeInput(fixture.host, 'name').value = 'B'
			requireValue(fixture.element.querySelector('select')).value = 'bad'
			expect(() => fixture.binding.read()).toThrow(FormBindingError)
			expect(fixture.document.values.name).toBe('A')
			const errors = createRecorder<readonly [unknown]>()
			fixture.binding.emitter.on('error', errors.handler)
			const duplicate = document.createElement('input')
			duplicate.name = 'name'
			fixture.element.append(duplicate)
			await waitForDelay()
			expect(errors.count).toBeGreaterThan(0)
			expect(isFormBindingError(errors.calls[0]?.[0])).toBe(true)
			duplicate.remove()
			await waitForDelay()
			expect(readNativeInput(fixture.host, 'name').value).toBe('B')
			fixture.binding.refresh()
			expect(readNativeInput(fixture.host, 'name').value).toBe('A')
		} finally {
			fixture.destroy()
		}
	})

	it('removes only its description token after an application appends help', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', rule: { required: true } }] },
			'<form><input name="name" aria-describedby="original"></form>',
		)
		const input = readNativeInput(fixture.host, 'name')
		try {
			fixture.document.touch('name')
			const owned = input.getAttribute('aria-describedby')
			input.setAttribute('aria-describedby', `${owned} added`)
			fixture.binding.destroy()
			expect(input.getAttribute('aria-describedby')).toBe('original added')
		} finally {
			fixture.destroy()
		}
	})

	it('refreshes summary targets when a missing control becomes reachable', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', rule: { custom: () => 'Supply an answer' } }] },
			'<form><div id="errors"></div></form>',
		)
		fixture.binding.destroy()
		const summary = requireValue(fixture.element.querySelector<HTMLElement>('#errors'))
		const binding = createFormBinding(fixture.element, fixture.document, { summary })
		try {
			fixture.document.touch('name')
			expect(summary.querySelector('a')).toBeNull()
			const input = document.createElement('input')
			input.name = 'name'
			fixture.element.append(input)
			await waitForDelay()
			expect(summary.querySelector('a')).not.toBeNull()
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})
	it('opens from the document, reads false, zero and absence, and preserves missing fields', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'name', control: 'text', default: 'Ada' },
					{ name: 'count', control: 'number', default: 2 },
					{ name: 'yes', control: 'confirm', default: true, rule: { required: true } },
					{ name: 'missing', control: 'text', default: 'kept' },
				],
			},
			'<form><input name="name" value="markup"><input name="count" type="number"><input name="yes" type="checkbox"><input name="unknown" value="ignored"></form>',
		)
		try {
			expect(readNativeInput(fixture.host, 'name').value).toBe('Ada')
			editNativeAnswer(fixture.host, 'name', '  ')
			editNativeAnswer(fixture.host, 'count', '0')
			editNativeAnswer(fixture.host, 'yes', false)
			expect(fixture.document.values).toEqual({ count: 0, yes: false, missing: 'kept' })
			expect(readNativeInput(fixture.host, 'yes').required).toBe(false)
			expect(fixture.document.baseline.name).toBe('Ada')
			fixture.document.fill('name', 'Grace')
			expect(readNativeInput(fixture.host, 'name').value).toBe('Grace')
		} finally {
			fixture.destroy()
		}
	})

	it('admits externally associated controls and observes membership without deleting answers', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', default: 'Ada' }] },
			'<form id="native-associated"></form><input name="name" form="native-associated">',
		)
		try {
			const control = readNativeInput(fixture.host, 'name')
			expect(control.value).toBe('Ada')
			editNativeAnswer(fixture.host, 'name', 'Grace')
			expect(fixture.document.values.name).toBe('Grace')
			control.remove()
			await waitForDelay()
			expect(fixture.document.values.name).toBe('Grace')
			const replacement = document.createElement('input')
			replacement.name = 'name'
			fixture.element.append(replacement)
			await waitForDelay()
			expect(replacement.value).toBe('Grace')
			replacement.setAttribute('form', 'other')
			await waitForDelay()
			expect(replacement.hasAttribute('aria-invalid')).toBe(false)
		} finally {
			fixture.destroy()
		}
	})

	it('refuses duplicate or incompatible controls before changing the DOM or answers', () => {
		const model = createForm({ fields: [{ name: 'name', control: 'text', default: 'Ada' }] })
		const element = document.createElement('form')
		element.innerHTML = '<input name="name" value="markup"><input name="name">'
		try {
			expect(() => createFormBinding(element, model)).toThrow(FormBindingError)
			expect(element.noValidate).toBe(false)
			expect(readNativeInput(element, 'name').value).toBe('markup')
			expect(model.emitter.count()).toBe(0)
		} finally {
			model.destroy()
		}
	})

	it('excludes native fieldsets, preserves logical disables, and keeps locked answers submitted', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'native', control: 'text', default: 'A' },
					{ name: 'model', control: 'text', default: 'B', disabled: true },
					{
						name: 'locked',
						control: 'select',
						choices: [
							{ value: 'a', label: 'A' },
							{ value: 'b', label: 'B' },
						],
						default: 'a',
						locked: true,
					},
				],
			},
			'<form><fieldset disabled><input name="native"></fieldset><input name="model"><select name="locked"><option>a</option><option>b</option></select></form>',
		)
		try {
			expect(fixture.document.disabled).toEqual(new Set(['native', 'model']))
			const fieldset = requireValue(fixture.element.querySelector('fieldset'))
			fieldset.disabled = false
			await waitForDelay()
			expect(fixture.document.disabled).toEqual(new Set(['model']))
			fixture.document.disable('native')
			fixture.binding.refresh()
			expect(readNativeInput(fixture.host, 'native').disabled).toBe(true)
			fixture.document.enable('native')
			expect(readNativeInput(fixture.host, 'native').disabled).toBe(false)
			editNativeAnswer(fixture.host, 'locked', 'b')
			expect(fixture.document.values.locked).toBe('a')
			expect(requireValue(fixture.element.querySelector('select')).value).toBe('a')
			const receipt = fixture.document.prepare()
			expect(receipt.success && receipt.value.values).toEqual({ native: 'A', locked: 'a' })
		} finally {
			fixture.destroy()
		}
	})

	it('preserves authored validity and descriptions, touches feedback, links summary and focuses errors', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'email', control: 'text', rule: { required: true } },
					{ name: 'missing', control: 'text', rule: { required: true } },
				],
			},
			'<form><input name="email" type="email" aria-describedby="help"><span id="help">Help</span><div id="feedback">Authored</div><div id="summary">Summary title</div></form>',
		)
		fixture.binding.destroy()
		const input = readNativeInput(fixture.host, 'email')
		const feedback = requireValue(fixture.element.querySelector<HTMLElement>('#feedback'))
		const summary = requireValue(fixture.element.querySelector<HTMLElement>('#summary'))
		input.setCustomValidity('Authored error')
		const binding = createFormBinding(fixture.element, fixture.document, {
			feedback: new Map([['email', feedback]]),
			summary,
		})
		try {
			expect(input.getAttribute('aria-invalid')).toBeNull()
			fixture.element.requestSubmit()
			expect(document.activeElement).toBe(input)
			expect(input.getAttribute('aria-invalid')).toBe('true')
			expect(input.getAttribute('aria-describedby')).toContain('help')
			expect(feedback.textContent).toContain('Authored')
			expect(summary.querySelector('a')).not.toBeNull()
			expect(summary.textContent).toContain('missing')
			expect(input.validationMessage).toBe('Authored error')
			input.setCustomValidity('')
			editNativeAnswer(fixture.host, 'email', 'ada@example.test')
			expect(input.validity.valid).toBe(true)
			fixture.document.invalidate('email', 'Server refuses')
			binding.refresh()
			binding.refresh()
			expect(fixture.document.errors.some((error) => error.message === 'Server refuses')).toBe(true)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
		expect(input.getAttribute('aria-describedby')).toBe('help')
		expect(input.hasAttribute('aria-invalid')).toBe(false)
		expect(input.validationMessage).toBe('')
		expect(feedback.textContent).toBe('Authored')
		expect(summary.textContent).toBe('Summary title')
	})

	it('prepares once, preserves later edits on acknowledgement, and resets to that baseline', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', default: 'Initial' }] },
			'<form><input name="name" value="markup"><button name="action" value="save">Save</button></form>',
		)
		const submissions = createRecorder<readonly [FormSubmission, HTMLElement | undefined]>()
		const errors = createRecorder<readonly [unknown]>()
		fixture.binding.emitter.on('submit', submissions.handler)
		fixture.binding.emitter.on('error', errors.handler)
		try {
			editNativeAnswer(fixture.host, 'name', 'A')
			const button = requireValue(fixture.element.querySelector('button'))
			fixture.element.requestSubmit(button)
			expect(submissions.count).toBe(1)
			expect(submissions.calls[0]?.[1]).toBe(button)
			expect(fixture.element.getAttribute('aria-busy')).toBe('true')
			expect(readNativeInput(fixture.host, 'name').disabled).toBe(false)
			fixture.element.requestSubmit(button)
			expect(submissions.count).toBe(1)
			expect(isFormBindingError(errors.calls[0]?.[0])).toBe(true)
			editNativeAnswer(fixture.host, 'name', 'B')
			const receipt = requireValue(fixture.document.pending)
			expect(fixture.document.accept(receipt)).toBe(true)
			expect(readNativeInput(fixture.host, 'name').value).toBe('B')
			expect(fixture.document.dirty).toBe(true)
			fixture.element.reset()
			expect(readNativeInput(fixture.host, 'name').value).toBe('A')
			expect(fixture.element.getAttribute('aria-busy')).toBe('false')
		} finally {
			fixture.destroy()
		}
	})

	it('returns each control without a field to its default on reset, and dispatches nothing for it', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', default: 'A' }] },
			`<form><input name="name"><input name="plain" value="p"><input value="unnamed">
			<textarea name="note">n</textarea><input name="check" type="checkbox" checked>
			<input name="pick" type="radio" value="1" checked><input name="pick" type="radio" value="2">
			<input name="papers" type="file"><output name="total">1</output>
			<select name="lane"><option>North</option><option selected>South</option></select>
			<select name="days" multiple><option selected>Mon</option><option>Tue</option></select></form>`,
		)
		const events = createRecorder<readonly [string]>()
		fixture.element.addEventListener('input', (event) => events.handler(event.type))
		fixture.element.addEventListener('change', (event) => events.handler(event.type))
		try {
			const resting = readNativeState(fixture.element)
			disturbNativeState(fixture.element)
			expect(readNativeState(fixture.element)).not.toEqual(resting)
			fixture.element.reset()
			expect(readNativeState(fixture.element)).toEqual(resting)
			expect(events.calls).toEqual([])
		} finally {
			fixture.destroy()
		}
	})

	it('keeps what a clear listener writes into a control without a field', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'size', control: 'number', default: 2 }] },
			'<form><input name="size" type="number"><input name="every" type="checkbox"></form>',
			{ size: 4 },
		)
		const every = readNativeInput(fixture.host, 'every')
		const checks = createRecorder<readonly [boolean]>()
		fixture.document.emitter.on('clear', () => {
			checks.handler(every.checked)
			every.checked = fixture.document.values.size === 4
		})
		try {
			fixture.document.fill('size', 9)
			every.checked = true
			fixture.element.reset()
			expect(fixture.document.values.size).toBe(4)
			// The listener reads the authored default, and its own write stands after the reset.
			expect(checks.calls).toEqual([[false]])
			expect(every.checked).toBe(true)
		} finally {
			fixture.destroy()
		}
	})

	it('keeps an edit of a control without a field after a cancelled reset', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', default: 'A' }] },
			'<form><input name="name"><input name="plain" value="p"></form>',
		)
		try {
			editNativeAnswer(fixture.host, 'plain', 'typed')
			fixture.element.addEventListener('reset', (event) => event.preventDefault(), {
				capture: true,
			})
			fixture.element.reset()
			expect(readNativeState(fixture.element)).toEqual(['A', 'typed'])
		} finally {
			fixture.destroy()
		}
	})

	it('ignores already-prevented submission and reset', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', default: 'A' }] },
			'<form><input name="name"></form>',
		)
		try {
			editNativeAnswer(fixture.host, 'name', 'B')
			const submit = new SubmitEvent('submit', { cancelable: true })
			submit.preventDefault()
			fixture.element.dispatchEvent(submit)
			expect(fixture.document.pending).toBeUndefined()
			const reset = new Event('reset', { cancelable: true })
			reset.preventDefault()
			fixture.element.dispatchEvent(reset)
			expect(fixture.document.values.name).toBe('B')
		} finally {
			fixture.destroy()
		}
	})

	it('drains reentrant rendering and isolates listener failure from domain failures', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text', default: 'A' }] },
			'<form><input name="name"></form>',
		)
		fixture.binding.destroy()
		const failures = createRecorder<readonly [unknown, string]>()
		const binding = createFormBinding(fixture.element, fixture.document, {
			error: failures.handler,
		})
		const domain = createRecorder<readonly [unknown]>()
		binding.emitter.on('error', domain.handler)
		binding.emitter.once('render', () => {
			fixture.document.fill('name', 'C')
			binding.refresh()
		})
		binding.emitter.on('render', () => {
			throw new Error('listener')
		})
		try {
			fixture.document.fill('name', 'B')
			await waitForDelay()
			expect(readNativeInput(fixture.host, 'name').value).toBe('C')
			expect(failures.count).toBeGreaterThan(0)
			expect(domain.count).toBe(0)
			binding.emitter.once('render', () => binding.destroy())
			fixture.document.fill('name', 'D')
			expect(binding.destroyed).toBe(true)
			fixture.document.fill('name', 'E')
			binding.read()
			binding.refresh()
			await waitForDelay()
			expect(readNativeInput(fixture.host, 'name').value).toBe('D')
			expect(fixture.document.status).toBe('editing')
			expect(fixture.element.noValidate).toBe(false)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('focuses the first refused field in document order when invalidate runs before abort', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'first', control: 'text', rule: { required: true } },
					{ name: 'second', control: 'text' },
				],
			},
			'<form><input name="first"><input name="second"><button type="submit">Save</button></form>',
			{ first: 'Ada', second: 'Grace' },
		)
		try {
			const save = requireValue(fixture.element.querySelector('button'))
			const second = readNativeInput(fixture.host, 'second')
			save.focus()
			fixture.element.requestSubmit(save)
			const receipt = requireValue(fixture.document.pending)
			fixture.document.fill('first', undefined)
			expect(fixture.document.invalidate('second', 'Server refused second', receipt)).toBe(true)
			expect(fixture.document.abort(receipt)).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(second)
		} finally {
			fixture.destroy()
		}
	})

	it('focuses the first refused field in document order when abort runs before invalidate in one task', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'first', control: 'text' },
					{ name: 'second', control: 'text' },
				],
			},
			'<form><input name="first"><input name="second"><button type="submit">Save</button></form>',
			{ first: 'Ada', second: 'Grace' },
		)
		try {
			const save = requireValue(fixture.element.querySelector('button'))
			const second = readNativeInput(fixture.host, 'second')
			save.focus()
			fixture.element.requestSubmit(save)
			const receipt = requireValue(fixture.document.pending)
			expect(fixture.document.abort(receipt)).toBe(true)
			expect(fixture.document.invalidate('second', 'Second refused')).toBe(true)
			expect(fixture.document.invalidate('first', 'First refused')).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(second)
		} finally {
			fixture.destroy()
		}
	})

	it('focuses the refused field after disabling the submit button while saving', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'email', control: 'text', rule: { required: true } }] },
			'<form><input name="email"><button type="submit">Save</button></form>',
			{ email: 'ada@example.test' },
		)
		try {
			const save = requireValue(fixture.element.querySelector('button'))
			const email = readNativeInput(fixture.host, 'email')
			save.focus()
			fixture.element.requestSubmit(save)
			const receipt = requireValue(fixture.document.pending)
			save.disabled = true
			expect(document.activeElement).toBe(save)
			await expect.poll(() => document.activeElement).toBe(document.body)
			expect(fixture.document.invalidate('email', 'Already registered', receipt)).toBe(true)
			expect(fixture.document.abort(receipt)).toBe(true)
			save.disabled = false
			await Promise.resolve()
			expect(document.activeElement).toBe(email)
		} finally {
			fixture.destroy()
		}
	})

	it('leaves focus untouched when focus moved to another field or outside the form before refusal', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'email', control: 'text', rule: { required: true } },
					{ name: 'note', control: 'text' },
				],
			},
			'<form><input name="email"><input name="note"><button type="submit">Save</button></form><button type="button" data-outside>Outside</button>',
			{ email: 'ada@example.test', note: 'Draft' },
		)
		try {
			const save = requireValue(fixture.element.querySelector('button'))
			const note = readNativeInput(fixture.host, 'note')
			const outside = requireValue(fixture.host.querySelector<HTMLButtonElement>('[data-outside]'))
			save.focus()
			fixture.element.requestSubmit(save)
			const first = requireValue(fixture.document.pending)
			note.focus()
			expect(fixture.document.invalidate('email', 'Taken', first)).toBe(true)
			expect(fixture.document.abort(first)).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(note)

			fixture.document.fill('email', 'grace@example.test')
			save.focus()
			fixture.element.requestSubmit(save)
			const second = requireValue(fixture.document.pending)
			outside.focus()
			expect(fixture.document.invalidate('email', 'Taken', second)).toBe(true)
			expect(fixture.document.abort(second)).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(outside)
		} finally {
			fixture.destroy()
		}
	})

	it('focuses the refused field when a submit listener invalidates and aborts in the same task', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'email', control: 'text', rule: { required: true } }] },
			'<form><input name="email"><button type="submit">Save</button></form>',
			{ email: 'ada@example.test' },
		)
		try {
			const save = requireValue(fixture.element.querySelector('button'))
			const email = readNativeInput(fixture.host, 'email')
			fixture.binding.emitter.once('submit', (receipt) => {
				fixture.document.invalidate('email', 'Refused synchronously', receipt)
				fixture.document.abort(receipt)
			})
			save.focus()
			fixture.element.requestSubmit(save)
			await Promise.resolve()
			expect(document.activeElement).toBe(email)

			fixture.document.fill('email', 'grace@example.test')
			fixture.binding.emitter.once('submit', (receipt) => {
				fixture.document.abort(receipt)
				fixture.document.invalidate('email', 'Refused after abort')
			})
			save.focus()
			fixture.element.requestSubmit(save)
			await Promise.resolve()
			expect(document.activeElement).toBe(email)
		} finally {
			fixture.destroy()
		}
	})

	it('reveals and focuses an unreachable field refused after submission', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'hidden', control: 'text', rule: { required: true } }] },
			'<form><div hidden><input name="hidden"></div><button type="submit">Save</button></form>',
			{ hidden: 'Ada' },
		)
		fixture.binding.destroy()
		const reveals = createRecorder<readonly [string]>()
		const pane = requireValue(fixture.element.querySelector('div'))
		const save = requireValue(fixture.element.querySelector('button'))
		const binding = createFormBinding(fixture.element, fixture.document, {
			reveal: (name) => {
				reveals.handler(name)
				pane.hidden = false
			},
		})
		try {
			save.focus()
			fixture.element.requestSubmit(save)
			const receipt = requireValue(fixture.document.pending)
			expect(fixture.document.invalidate('hidden', 'Server refused', receipt)).toBe(true)
			expect(fixture.document.abort(receipt)).toBe(true)
			await Promise.resolve()
			expect(reveals.calls).toEqual([['hidden']])
			expect(document.activeElement).toBe(readNativeInput(fixture.host, 'hidden'))
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('reports a throwing reveal hook after an aborted submission and leaves focus untouched', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'hidden', control: 'text', rule: { required: true } }] },
			'<form><div hidden><input name="hidden"></div><button type="submit">Save</button></form>',
			{ hidden: 'Ada' },
		)
		fixture.binding.destroy()
		const errors = createRecorder<readonly [unknown]>()
		const failure = new Error('Late reveal failed')
		const save = requireValue(fixture.element.querySelector('button'))
		const binding = createFormBinding(fixture.element, fixture.document, {
			reveal: () => {
				throw failure
			},
			on: { error: errors.handler },
		})
		try {
			save.focus()
			fixture.element.requestSubmit(save)
			const receipt = requireValue(fixture.document.pending)
			expect(fixture.document.invalidate('hidden', 'Server refused', receipt)).toBe(true)
			expect(fixture.document.abort(receipt)).toBe(true)
			await Promise.resolve()
			expect(errors.calls).toEqual([[failure]])
			expect(document.activeElement).toBe(save)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('releases listeners and stops focusing when a post-refusal reveal hook destroys the binding', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'first', control: 'text' },
					{ name: 'second', control: 'text' },
				],
			},
			'<form><div hidden><input name="first"></div><div hidden><input name="second"></div><button type="submit">Save</button></form>',
			{ first: 'Ada', second: 'Grace' },
		)
		fixture.binding.destroy()
		const reveals = createRecorder<readonly [string]>()
		const save = requireValue(fixture.element.querySelector('button'))
		const binding = createFormBinding(fixture.element, fixture.document, {
			reveal: (name) => {
				reveals.handler(name)
				binding.destroy()
			},
		})
		try {
			save.focus()
			fixture.element.requestSubmit(save)
			const receipt = requireValue(fixture.document.pending)
			expect(fixture.document.invalidate('first', 'First refused', receipt)).toBe(true)
			expect(fixture.document.invalidate('second', 'Second refused', receipt)).toBe(true)
			expect(fixture.document.abort(receipt)).toBe(true)
			await Promise.resolve()
			expect(binding.destroyed).toBe(true)
			expect(fixture.document.emitter.count()).toBe(0)
			expect(reveals.calls).toEqual([['first']])
			expect(document.activeElement).toBe(save)
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('stops focusing the earlier refusal and tracks the next receipt when reveal submits again', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{ name: 'hidden', control: 'text', rule: { required: true } },
					{ name: 'visible', control: 'text', rule: { required: true } },
				],
			},
			'<form><div hidden><input name="hidden"></div><input name="visible"><button type="submit">Save</button></form>',
			{ hidden: 'Old', visible: 'Ok' },
		)
		fixture.binding.destroy()
		const pane = requireValue(fixture.element.querySelector('div'))
		const save = requireValue(fixture.element.querySelector('button'))
		const visible = readNativeInput(fixture.host, 'visible')
		const binding = createFormBinding(fixture.element, fixture.document, {
			reveal: () => {
				pane.hidden = false
				fixture.document.fill('hidden', 'Fixed')
				fixture.element.requestSubmit(save)
			},
		})
		try {
			save.focus()
			fixture.element.requestSubmit(save)
			const first = requireValue(fixture.document.pending)
			expect(fixture.document.invalidate('hidden', 'Server refused hidden', first)).toBe(true)
			expect(fixture.document.abort(first)).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(save)
			const next = requireValue(fixture.document.pending)
			expect(next).not.toBe(first)
			expect(fixture.document.invalidate('visible', 'Server refused visible', next)).toBe(true)
			expect(fixture.document.abort(next)).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(visible)
		} finally {
			binding.destroy()
			expect(fixture.document.emitter.count()).toBe(0)
			fixture.destroy()
		}
	})

	it('ignores an abort for a receipt prepared outside the binding', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'email', control: 'text', rule: { required: true } }] },
			'<form><input name="email"><button type="submit">Save</button></form>',
			{ email: 'ada@example.test' },
		)
		try {
			const save = requireValue(fixture.element.querySelector('button'))
			save.focus()
			expect(fixture.document.prepare().success).toBe(true)
			const receipt = requireValue(fixture.document.pending)
			expect(fixture.document.invalidate('email', 'External refusal', receipt)).toBe(true)
			expect(fixture.document.abort(receipt)).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(save)
		} finally {
			fixture.destroy()
		}
	})

	it('moves nothing after accepting a binding submission', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'email', control: 'text', rule: { required: true } }] },
			'<form><input name="email"><button type="submit">Save</button></form>',
			{ email: 'ada@example.test' },
		)
		try {
			const save = requireValue(fixture.element.querySelector('button'))
			save.focus()
			fixture.element.requestSubmit(save)
			const accepted = requireValue(fixture.document.pending)
			expect(fixture.document.accept(accepted)).toBe(true)
			expect(fixture.document.invalidate('email', 'Later refusal')).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(save)
		} finally {
			fixture.destroy()
		}
	})

	it('moves nothing when clear aborts a pending submission and leaves a ruleless error', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'email', control: 'text', rule: { required: true } }] },
			'<form><input name="email"><button type="submit">Save</button></form>',
			{ email: 'ada@example.test' },
		)
		try {
			const save = requireValue(fixture.element.querySelector('button'))
			save.focus()
			fixture.element.requestSubmit(save)
			fixture.document.clear()
			expect(fixture.document.invalidate('email', 'Post-clear refusal')).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(save)
		} finally {
			fixture.destroy()
		}
	})

	it('moves nothing when a later preparation supersedes an aborted submission in the same task', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'email', control: 'text', rule: { required: true } }] },
			'<form><input name="email"><button type="submit">Save</button></form>',
			{ email: 'ada@example.test' },
		)
		try {
			const save = requireValue(fixture.element.querySelector('button'))
			save.focus()
			fixture.element.requestSubmit(save)
			const superseded = requireValue(fixture.document.pending)
			expect(fixture.document.invalidate('email', 'Superseded refusal', superseded)).toBe(true)
			expect(fixture.document.abort(superseded)).toBe(true)
			fixture.document.fill('email', 'linus@example.test')
			expect(fixture.document.prepare().success).toBe(true)
			const pending = requireValue(fixture.document.pending)
			expect(fixture.document.invalidate('email', 'Pending refusal', pending)).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(save)
		} finally {
			fixture.destroy()
		}
	})

	it('moves nothing when an abort leaves no error without a rule', async () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'email', control: 'text', rule: { required: true } }] },
			'<form><input name="email"><button type="submit">Save</button></form>',
			{ email: 'ada@example.test' },
		)
		try {
			const save = requireValue(fixture.element.querySelector('button'))
			save.focus()
			fixture.element.requestSubmit(save)
			const ruleOnly = requireValue(fixture.document.pending)
			fixture.document.fill('email', undefined)
			expect(fixture.document.abort(ruleOnly)).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(save)

			fixture.document.fill('email', 'ada@example.test')
			save.focus()
			fixture.element.requestSubmit(save)
			const clean = requireValue(fixture.document.pending)
			expect(fixture.document.abort(clean)).toBe(true)
			await Promise.resolve()
			expect(document.activeElement).toBe(save)
		} finally {
			fixture.destroy()
		}
	})

	it('moves nothing when the binding or document is destroyed before the refusal microtask runs', async () => {
		const destroyed = createNativeFormFixture(
			{ fields: [{ name: 'email', control: 'text', rule: { required: true } }] },
			'<form><input name="email"><button type="submit">Save</button></form>',
			{ email: 'ada@example.test' },
		)
		try {
			const save = requireValue(destroyed.element.querySelector('button'))
			save.focus()
			destroyed.element.requestSubmit(save)
			const receipt = requireValue(destroyed.document.pending)
			expect(destroyed.document.invalidate('email', 'Destroyed refusal', receipt)).toBe(true)
			expect(destroyed.document.abort(receipt)).toBe(true)
			destroyed.binding.destroy()
			await Promise.resolve()
			expect(document.activeElement).toBe(save)
		} finally {
			destroyed.destroy()
		}

		const abandoned = createNativeFormFixture(
			{ fields: [{ name: 'email', control: 'text', rule: { required: true } }] },
			'<form><input name="email"><button type="submit">Save</button></form>',
			{ email: 'ada@example.test' },
		)
		try {
			const save = requireValue(abandoned.element.querySelector('button'))
			save.focus()
			abandoned.element.requestSubmit(save)
			const receipt = requireValue(abandoned.document.pending)
			expect(abandoned.document.invalidate('email', 'Abandoned refusal', receipt)).toBe(true)
			abandoned.document.destroy()
			await Promise.resolve()
			expect(abandoned.binding.destroyed).toBe(true)
			expect(document.activeElement).toBe(save)
		} finally {
			abandoned.destroy()
		}
	})

	it('shows a field sentence one time in feedback and summary when a rule and a native constraint fail together', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{
						name: 'count',
						label: 'Count',
						control: 'number',
						message: 'Enter an even number from 5 up.',
						rule: { minimum: 5 },
					},
				],
			},
			'<form><input name="count" type="number" min="5" step="2"><div data-summary></div></form>',
		)
		fixture.binding.destroy()
		const summary = requireValue(fixture.element.querySelector<HTMLElement>('[data-summary]'))
		const binding = createFormBinding(fixture.element, fixture.document, { summary })
		try {
			editNativeAnswer(fixture.host, 'count', '2')
			fixture.document.touch('count')
			const input = readNativeInput(fixture.host, 'count')
			const feedback = requireValue(fixture.host.querySelector('[data-form-feedback="count"]'))
			const items = Array.from(summary.querySelectorAll('li'), (entry) => entry.textContent)

			expect(input.validity.rangeUnderflow).toBe(true)
			expect(input.validity.stepMismatch).toBe(true)
			expect(feedback.textContent).toBe('Enter an even number from 5 up.')
			expect(items).toStrictEqual(['Count: Enter an even number from 5 up.'])
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('shows a field sentence one time in feedback and summary across a failed radio group', () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{
						name: 'plan',
						label: 'Plan',
						control: 'select',
						message: 'Choose a plan.',
						choices: [
							{ value: 'free', label: 'Free' },
							{ value: 'pro', label: 'Pro' },
						],
					},
				],
			},
			'<form><input type="radio" name="plan" value="free" required><input type="radio" name="plan" value="pro"><div data-summary></div></form>',
		)
		fixture.binding.destroy()
		const summary = requireValue(fixture.element.querySelector<HTMLElement>('[data-summary]'))
		const binding = createFormBinding(fixture.element, fixture.document, { summary })
		try {
			fixture.document.touch('plan')
			const radios = Array.from(
				fixture.element.querySelectorAll<HTMLInputElement>('input[name="plan"]'),
			)
			const feedback = requireValue(fixture.host.querySelector('[data-form-feedback="plan"]'))
			const items = Array.from(summary.querySelectorAll('li'), (entry) => entry.textContent)

			expect(radios.every((radio) => radio.validity.valueMissing)).toBe(true)
			expect(feedback.textContent).toBe('Choose a plan.')
			expect(items).toStrictEqual(['Plan: Choose a plan.'])
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('shows a field sentence one time for native bad input beside custom, invalidate, and authored validity', async () => {
		const fixture = createNativeFormFixture(
			{
				fields: [
					{
						name: 'age',
						label: 'Age',
						control: 'number',
						message: 'Enter a whole number.',
						rule: { custom: () => 'Custom check.' },
					},
				],
			},
			'<form><input name="age" type="number" min="5"><div data-summary></div></form>',
		)
		fixture.binding.destroy()
		const summary = requireValue(fixture.element.querySelector<HTMLElement>('[data-summary]'))
		const binding = createFormBinding(fixture.element, fixture.document, { summary })
		try {
			const age = readNativeInput(fixture.host, 'age')
			await userEvent.click(age)
			await userEvent.keyboard('-')
			age.setCustomValidity('Authored check.')
			fixture.document.invalidate('age', 'Server check.')
			fixture.document.touch('age')

			const feedback = requireValue(fixture.host.querySelector('[data-form-feedback="age"]'))
			const items = Array.from(summary.querySelectorAll('li'), (entry) => entry.textContent)

			expect(feedback.textContent).toBe(
				'Custom check.\nServer check.\nAuthored check.\nEnter a whole number.',
			)
			expect(items).toStrictEqual([
				'Age: Custom check.',
				'Age: Server check.',
				'Age: Authored check.',
				'Age: Enter a whole number.',
			])
		} finally {
			binding.destroy()
			fixture.destroy()
		}
	})

	it('keeps both native summary lines for two required checkboxes without a message or with an empty message', () => {
		const plain = createNativeFormFixture(
			{
				fields: [
					{
						name: 'topics',
						label: 'Topics',
						control: 'checkbox',
						choices: [
							{ value: 'a', label: 'A' },
							{ value: 'b', label: 'B' },
						],
					},
				],
			},
			'<form><input type="checkbox" name="topics" value="a" required><input type="checkbox" name="topics" value="b" required><div data-summary></div></form>',
		)
		plain.binding.destroy()
		const plainSummary = requireValue(plain.element.querySelector<HTMLElement>('[data-summary]'))
		const plainBinding = createFormBinding(plain.element, plain.document, {
			summary: plainSummary,
		})
		try {
			plain.document.touch('topics')
			expect(plainSummary.querySelectorAll('li')).toHaveLength(2)
		} finally {
			plainBinding.destroy()
			plain.destroy()
		}

		const blank = createNativeFormFixture(
			{
				fields: [
					{
						name: 'topics',
						label: 'Topics',
						control: 'checkbox',
						message: '',
						choices: [
							{ value: 'a', label: 'A' },
							{ value: 'b', label: 'B' },
						],
					},
				],
			},
			'<form><input type="checkbox" name="topics" value="a" required><input type="checkbox" name="topics" value="b" required><div data-summary></div></form>',
		)
		blank.binding.destroy()
		const blankSummary = requireValue(blank.element.querySelector<HTMLElement>('[data-summary]'))
		const blankBinding = createFormBinding(blank.element, blank.document, {
			summary: blankSummary,
		})
		try {
			blank.document.touch('topics')
			expect(blankSummary.querySelectorAll('li')).toHaveLength(2)
		} finally {
			blankBinding.destroy()
			blank.destroy()
		}
	})
})
