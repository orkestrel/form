import type { FormBindingInterface, FormControl } from '@src/browser'
import type {
	FieldValue,
	FormField,
	FormInterface,
	FormPreparationResult,
	FormSchema,
	FormSubmission,
	FormValues,
} from '@src/core'
import type { MatrixCase, MatrixSubject, RecorderInterface, StateScenario } from '@orkestrel/test'
import type { BindingLifecycleEvent, BindingLifecycleState } from './setup.js'
import {
	createFormBinding,
	isFormBindingError,
	isFormControl,
	readForm,
	readFormControls,
	resetFormControls,
} from '@src/browser'
import { auditSchema, createForm, matchesField, matchesValue } from '@src/core'
import { attempt } from '@orkestrel/contract'
import { createRecorder, requireValue, waitForDelay } from '@orkestrel/test'
import { cdp, userEvent } from 'vitest/browser'
import { createProjectionSubject } from './setup.js'

export interface NativeFormFixture {
	readonly host: HTMLDivElement
	readonly element: HTMLFormElement
	readonly document: FormInterface
	readonly binding: FormBindingInterface
	destroy(): void
}

export interface MarkupFormFixture {
	readonly host: HTMLDivElement
	readonly element: HTMLFormElement
	destroy(): void
}

/** Mounts a connected DOM container carrying one native form for markup-reader proofs. */
export function createMarkupForm(markup: string): MarkupFormFixture {
	const host = document.createElement('div')
	host.innerHTML = markup
	const element = host.querySelector('form')
	if (element === null) {
		host.remove()
		throw new Error('The fixture requires a form')
	}
	document.body.append(host)
	return {
		host,
		element,
		destroy() {
			host.remove()
		},
	}
}

export interface NativeControlCase {
	readonly label: string
	readonly field: FormField
	readonly markup: string
	readonly value: FieldValue
	readonly edited: FieldValue
}

export const NATIVE_CONTROL_CASES: readonly NativeControlCase[] = Object.freeze([
	{
		label: 'text',
		field: { control: 'text', name: 'answer' },
		markup: '<input name="answer">',
		value: 'Ada',
		edited: 'Grace',
	},
	{
		label: 'search',
		field: { control: 'text', name: 'answer' },
		markup: '<input type="search" name="answer">',
		value: 'Ada',
		edited: 'Grace',
	},
	{
		label: 'email',
		field: { control: 'text', name: 'answer' },
		markup: '<input type="email" name="answer">',
		value: 'ada@example.test',
		edited: 'grace@example.test',
	},
	{
		label: 'url',
		field: { control: 'text', name: 'answer' },
		markup: '<input type="url" name="answer">',
		value: 'https://example.test/a',
		edited: 'https://example.test/b',
	},
	{
		label: 'tel',
		field: { control: 'text', name: 'answer' },
		markup: '<input type="tel" name="answer">',
		value: '123',
		edited: '456',
	},
	{
		label: 'hidden',
		field: { control: 'text', name: 'answer' },
		markup: '<input type="hidden" name="answer">',
		value: 'Ada',
		edited: 'Grace',
	},
	{
		label: 'password',
		field: { control: 'password', name: 'answer' },
		markup: '<input type="password" name="answer">',
		value: 'first',
		edited: 'second',
	},
	{
		label: 'editor',
		field: { control: 'editor', name: 'answer' },
		markup: '<textarea name="answer"></textarea>',
		value: 'first\nline',
		edited: 'second\nline',
	},
	{
		label: 'number',
		field: { control: 'number', name: 'answer' },
		markup: '<input type="number" name="answer">',
		value: 1,
		edited: 0,
	},
	{
		label: 'range',
		field: { control: 'number', name: 'answer' },
		markup: '<input type="range" name="answer">',
		value: 10,
		edited: 20,
	},
	{
		label: 'date',
		field: { control: 'date', name: 'answer' },
		markup: '<input type="date" name="answer">',
		value: '2026-01-01',
		edited: '2026-02-01',
	},
	{
		label: 'time',
		field: { control: 'time', name: 'answer' },
		markup: '<input type="time" name="answer">',
		value: '10:00',
		edited: '12:00',
	},
	{
		label: 'datetime',
		field: { control: 'datetime', name: 'answer' },
		markup: '<input type="datetime-local" name="answer">',
		value: '2026-01-01T10:00',
		edited: '2026-02-01T12:00',
	},
	{
		label: 'color',
		field: { control: 'color', name: 'answer' },
		markup: '<input type="color" name="answer">',
		value: '#123456',
		edited: '#abcdef',
	},
	{
		label: 'confirm',
		field: { control: 'confirm', name: 'answer' },
		markup: '<input type="checkbox" name="answer">',
		value: true,
		edited: false,
	},
	{
		label: 'select',
		field: {
			control: 'select',
			name: 'answer',
			choices: [
				{ value: 'a', label: 'A' },
				{ value: 'b', label: 'B' },
			],
		},
		markup: '<select name="answer"><option>a</option><option>b</option></select>',
		value: 'a',
		edited: 'b',
	},
])

export function createNativeFormFixture(
	schema: FormSchema,
	markup: string,
	values?: FormValues,
): NativeFormFixture {
	const host = document.createElement('div')
	host.innerHTML = markup
	const element = host.querySelector('form')
	if (element === null) {
		host.remove()
		throw new Error('The fixture requires a form')
	}
	const model = createForm(schema, values === undefined ? undefined : { values })
	try {
		document.body.append(host)
		const binding = createFormBinding(element, model)
		return {
			host,
			element,
			document: model,
			binding,
			destroy() {
				binding.destroy()
				model.destroy()
				host.remove()
			},
		}
	} catch (error) {
		model.destroy()
		host.remove()
		throw error
	}
}

export function readNativeInput(host: ParentNode, name: string): HTMLInputElement {
	const control = Array.from(host.querySelectorAll('input')).find((input) => input.name === name)
	if (control === undefined) throw new Error(`Missing input: ${name}`)
	return control
}

export function editNativeAnswer(host: ParentNode, name: string, value: string | boolean): void {
	const control = Array.from(host.querySelectorAll('input,textarea,select')).find(
		(element) => isFormControl(element) && element.name === name,
	)
	if (!isFormControl(control)) throw new Error(`Missing control: ${name}`)
	if (typeof value === 'boolean' && control instanceof HTMLInputElement) control.checked = value
	else control.value = String(value)
	control.dispatchEvent(new Event('input', { bubbles: true }))
}

/** Reads what each control of a form holds, in native order. */
export function readNativeState(element: HTMLFormElement): readonly unknown[] {
	return Array.from(element.elements, (control) => {
		if (control instanceof HTMLSelectElement)
			return Array.from(control.selectedOptions, (option) => option.value)
		if (control instanceof HTMLInputElement) {
			if (control.type === 'file') return control.files?.length
			if (control.type === 'checkbox' || control.type === 'radio') return control.checked
			return control.value
		}
		return control instanceof HTMLTextAreaElement || control instanceof HTMLOutputElement
			? control.value
			: undefined
	})
}

/** Moves each control of a form away from the default its markup declares. */
export function disturbNativeState(element: HTMLFormElement): void {
	const files = new DataTransfer()
	files.items.add(new File(['a'], 'manifest.pdf'))
	for (const control of element.elements) {
		if (control instanceof HTMLSelectElement)
			for (const option of control.options) option.selected = !option.defaultSelected
		else if (control instanceof HTMLInputElement && control.type === 'file')
			control.files = files.files
		else if (
			control instanceof HTMLInputElement &&
			(control.type === 'checkbox' || control.type === 'radio')
		)
			control.checked = !control.defaultChecked
		else if (
			control instanceof HTMLInputElement ||
			control instanceof HTMLTextAreaElement ||
			control instanceof HTMLOutputElement
		)
			control.value = 'edited'
	}
}

/** Holds the feedback attributes a page wrote on an element before a binding projects on it. */
export interface AuthoredFeedback {
	readonly invalid: string | null
	readonly description: string | null
}

/** Maps each `authored` value of the presentation matrix to the attributes it writes. */
export const AUTHORED_FEEDBACK: ReadonlyMap<string, AuthoredFeedback> = new Map([
	['bare', { invalid: null, description: null }],
	['plain', { invalid: 'grammar', description: 'hint' }],
	['loose', { invalid: '', description: '  hint   other ' }],
])

const PRESENTATION_SCHEMA: FormSchema = Object.freeze({
	fields: Object.freeze([
		Object.freeze({ control: 'text', name: 'alpha' }),
		Object.freeze({ control: 'text', name: 'beta' }),
		Object.freeze({ control: 'text', name: 'port', rule: Object.freeze({ required: true }) }),
		Object.freeze({ control: 'text', name: 'dock', rule: Object.freeze({ required: true }) }),
		Object.freeze({ control: 'text', name: 'spare', rule: Object.freeze({ required: true }) }),
	]),
})

/** Maps each `element` value of the presentation matrix to its markup inside and after the form. */
const PRESENTATION_MARKUP: ReadonlyMap<string, readonly [string, string]> = new Map([
	['plain', ['<b tabindex="-1" data-first>One</b><b tabindex="-1" data-second>Two</b>', '']],
	['control', ['<input name="alpha" data-first><input name="beta" data-second>', '']],
	['external', ['', '<input data-first><input data-second>']],
])

/**
 * Reads what a binding left on an element that can present a control.
 *
 * @param host - The tree that holds the binding's feedback and summary.
 * @param element - The element to read.
 * @param authored - The attributes the page wrote on the element.
 * @param field - The one field the element presents, or undefined for an element that presents none.
 * @returns `authored`, `cleared`, `refused`, or `stale`, as the presentation matrix defines them.
 */
export function readPresentationFeedback(
	host: ParentNode,
	element: Element,
	authored: AuthoredFeedback,
	field?: string,
): string {
	const invalid = element.getAttribute('aria-invalid')
	const description = element.getAttribute('aria-describedby')
	// A binding keeps the ID it gave a summary target while that element still presents a field.
	if (field === undefined && element.id !== '') return 'stale'
	if (invalid === authored.invalid && description === authored.description) return 'authored'
	const feedback = new Map(
		Array.from(host.querySelectorAll('[data-form-feedback]'), (node) => [
			node.id,
			node.getAttribute('data-form-feedback'),
		]),
	)
	const tokens = (description ?? '').split(/\s+/).filter((token) => token !== '')
	const kept = (authored.description ?? '').split(/\s+/).filter((token) => token !== '')
	const fields = tokens.filter((token) => feedback.has(token)).map((token) => feedback.get(token))
	if (tokens.filter((token) => !feedback.has(token)).join(' ') !== kept.join(' ')) return 'stale'
	if (invalid === null && fields.length === 0) return 'cleared'
	return invalid === 'true' && fields.length === 1 && fields[0] === field ? 'refused' : 'stale'
}

/** Drives one real `FormBinding` through a presentation subject and returns what it observed. */
export function drivePresentationCase(subject: MatrixSubject): MatrixCase {
	const [inside, after] = requireValue(PRESENTATION_MARKUP.get(String(subject.element)))
	const authored = requireValue(AUTHORED_FEEDBACK.get(String(subject.authored)))
	const host = document.createElement('div')
	host.innerHTML = `<form>${inside}<input name="port"><input name="dock"><div data-summary></div></form>${after}`
	const element = requireValue(host.querySelector('form'))
	const summary = requireValue(host.querySelector<HTMLElement>('[data-summary]'))
	const first = requireValue(host.querySelector<HTMLElement>('[data-first]'))
	const second = requireValue(host.querySelector<HTMLElement>('[data-second]'))
	const port = readNativeInput(host, 'port')
	const dock = readNativeInput(host, 'dock')
	for (const node of [first, second, port]) {
		if (authored.invalid !== null) node.setAttribute('aria-invalid', authored.invalid)
		if (authored.description !== null) node.setAttribute('aria-describedby', authored.description)
	}
	const presentations = new Map<FormControl, HTMLElement>()
	if (subject.pair !== 'added') presentations.set(port, first)
	if (subject.pair === 'swapped') presentations.set(dock, second)
	document.body.append(host)
	const values = subject.field === 'valid' ? { port: 'Riga', dock: 'North', spare: 'South' } : {}
	const model = createForm(PRESENTATION_SCHEMA, { values })
	const binding = createFormBinding(element, model, { presentations, summary })
	try {
		// The last touch leaves the summary painted once, before the drain that would record its IDs.
		for (const name of ['alpha', 'beta', 'dock', 'spare', 'port']) model.touch(name)
		if (subject.destroy === 'before') binding.destroy()
		if (subject.pair === 'added') presentations.set(port, first)
		if (subject.pair === 'removed') presentations.delete(port)
		if (subject.pair === 'replaced' || subject.pair === 'swapped') presentations.set(port, second)
		if (subject.pair === 'swapped') presentations.set(dock, first)
		if (subject.control === 'leaves') port.remove()
		if (subject.control === 'disabled') port.disabled = true
		if (subject.control === 'renamed') port.name = 'spare'
		if (subject.destroy !== 'undrained') binding.refresh()
		if (subject.destroy !== 'never') binding.destroy()
		const name = binding.destroyed || subject.control === 'leaves' ? undefined : port.name
		const mapped = subject.pair === 'unchanged' || subject.pair === 'added' ? name : undefined
		const link = host.querySelector(`a[data-form-field="${port.name}"]`)
		const target = Object.entries({ first, second, native: port }).find(
			([, node]) => link?.getAttribute('href') === `#${node.id}`,
		)
		return {
			label: Object.values(subject).join('/'),
			subject,
			observed: {
				first: readPresentationFeedback(
					host,
					first,
					authored,
					subject.pair === 'swapped' && !binding.destroyed ? 'dock' : mapped,
				),
				second: readPresentationFeedback(
					host,
					second,
					authored,
					subject.pair === 'replaced' || subject.pair === 'swapped' ? name : undefined,
				),
				native: readPresentationFeedback(host, port, authored, name),
				link: link === null ? 'absent' : (target?.[0] ?? 'dead'),
			},
		}
	} finally {
		binding.destroy()
		model.destroy()
		host.remove()
	}
}

const BROWSER_SCENARIO_SCHEMA: FormSchema = Object.freeze({
	fields: Object.freeze([
		Object.freeze({
			control: 'text',
			name: 'email',
			rule: Object.freeze({ required: true, email: true }),
		}),
		Object.freeze({
			control: 'text',
			name: 'note',
		}),
	]),
})

const BROWSER_SCENARIO_MARKUP =
	'<form><input name="email"><input name="note"><input name="plain" value="default"><button type="button" data-action>Action</button><button type="submit">Save</button><button type="reset">Reset</button></form>'

/** Owns one real browser `FormBinding` fixture for matrix and statechart proofs. */
export class BrowserScenarioHarness {
	readonly #fixture: NativeFormFixture
	readonly #binding: FormBindingInterface
	readonly #email: HTMLInputElement
	readonly #note: HTMLInputElement
	readonly #action: HTMLButtonElement
	readonly #renders: RecorderInterface<readonly []>
	readonly #errors: RecorderInterface<readonly [unknown]>
	readonly #submissions: RecorderInterface<readonly [FormSubmission, HTMLElement | undefined]>
	readonly #clears: RecorderInterface<readonly []>
	readonly #defer: boolean
	#state: BindingLifecycleState = 'bound'

	constructor(options?: { readonly defer?: boolean }) {
		this.#defer = options?.defer ?? false
		this.#fixture = createNativeFormFixture(BROWSER_SCENARIO_SCHEMA, BROWSER_SCENARIO_MARKUP)
		this.#fixture.binding.destroy()
		this.#renders = createRecorder<readonly []>()
		this.#errors = createRecorder<readonly [unknown]>()
		this.#submissions = createRecorder<readonly [FormSubmission, HTMLElement | undefined]>()
		this.#clears = createRecorder<readonly []>()
		this.#binding = createFormBinding(this.#fixture.element, this.#fixture.document, {
			defer: this.#defer,
			on: {
				render: this.#renders.handler,
				error: this.#errors.handler,
				submit: this.#submissions.handler,
			},
		})
		this.#fixture.document.emitter.on('clear', this.#clears.handler)
		// Prevent native page navigation when driving submit after FormBinding.destroy() removes its listener.
		this.#fixture.host.addEventListener('submit', (event) => event.preventDefault())
		this.#email = readNativeInput(this.#fixture.host, 'email')
		this.#note = readNativeInput(this.#fixture.host, 'note')
		this.#action = requireValue(this.#fixture.element.querySelector('button[data-action]'))
	}

	get binding(): FormBindingInterface {
		return this.#binding
	}

	get document(): FormInterface {
		return this.#fixture.document
	}

	get state(): BindingLifecycleState {
		return this.#state
	}

	async arrange(state: BindingLifecycleState, valid: boolean): Promise<void> {
		if (valid) editNativeAnswer(this.#fixture.host, 'email', 'ada@example.com')
		if (state === 'bound') {
			this.#state = 'bound'
			return
		}
		if (state === 'pressing') {
			this.#email.focus()
			this.#action.dispatchEvent(
				new PointerEvent('pointerdown', {
					bubbles: true,
					isPrimary: true,
					button: 0,
					pointerId: 1,
				}),
			)
			this.#action.focus()
			this.#state = 'pressing'
			return
		}
		if (state === 'deferred') {
			this.#email.focus()
			this.#action.dispatchEvent(
				new PointerEvent('pointerdown', {
					bubbles: true,
					isPrimary: true,
					button: 0,
					pointerId: 1,
				}),
			)
			this.#action.focus()
			this.#action.addEventListener('click', (event) => event.preventDefault(), { once: true })
			this.#action.dispatchEvent(
				new PointerEvent('pointerup', { bubbles: true, isPrimary: true, button: 0, pointerId: 1 }),
			)
			this.#action.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
			// Yield one macrotask so FormBinding's zero-millisecond press-settlement timer runs.
			await waitForDelay()
			this.#state = 'deferred'
			return
		}
		if (state === 'busy') {
			editNativeAnswer(this.#fixture.host, 'email', 'ada@example.com')
			this.#fixture.document.disable('note')
			this.#fixture.element.requestSubmit()
			this.#fixture.document.enable('note')
			if (!valid) editNativeAnswer(this.#fixture.host, 'email', '')
			this.#state = 'busy'
			return
		}
		this.#binding.destroy()
		this.#state = 'destroyed'
	}

	async act(event: BindingLifecycleEvent): Promise<string> {
		const starting = this.#state
		this.#renders.clear()
		this.#errors.clear()
		this.#submissions.clear()
		this.#clears.clear()

		switch (event) {
			case 'input': {
				const next =
					this.#email.value === 'grace@example.com' ? 'ada@example.com' : 'grace@example.com'
				editNativeAnswer(this.#fixture.host, 'email', next)
				return starting === 'destroyed' ? 'ignored' : 'applied'
			}
			case 'blur': {
				const emailBefore = this.#fixture.document.touched.has('email')
				this.#note.dispatchEvent(
					new FocusEvent('focusout', { bubbles: true, relatedTarget: this.#action }),
				)
				if (starting === 'destroyed') return 'ignored'
				if (starting === 'pressing') return 'deferred'
				if (
					starting === 'deferred' &&
					!emailBefore &&
					this.#fixture.document.touched.has('email')
				) {
					this.#state = 'bound'
				}
				return 'applied'
			}
			case 'pointerdown': {
				this.#action.dispatchEvent(
					new PointerEvent('pointerdown', {
						bubbles: true,
						isPrimary: true,
						button: 0,
						pointerId: 2,
					}),
				)
				this.#note.dispatchEvent(
					new FocusEvent('focusout', { bubbles: true, relatedTarget: this.#action }),
				)
				if (starting === 'destroyed') return 'ignored'
				const held = !this.#fixture.document.touched.has('note')
				if (!held) return 'ignored'
				if (starting !== 'busy') this.#state = 'pressing'
				return 'held'
			}
			case 'release-commit': {
				const emailBefore = this.#fixture.document.touched.has('email')
				this.#action.dispatchEvent(
					new PointerEvent('pointerup', {
						bubbles: true,
						isPrimary: true,
						button: 0,
						pointerId: 1,
					}),
				)
				this.#action.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
				// Yield one macrotask so FormBinding's zero-millisecond press-settlement timer runs.
				await waitForDelay()
				if (
					(starting === 'pressing' || starting === 'deferred') &&
					!emailBefore &&
					this.#fixture.document.touched.has('email')
				) {
					this.#state = 'bound'
					return 'applied'
				}
				return 'ignored'
			}
			case 'release-prevented': {
				const emailBefore = this.#fixture.document.touched.has('email')
				this.#action.addEventListener('click', (clickEvent) => clickEvent.preventDefault(), {
					once: true,
				})
				this.#action.dispatchEvent(
					new PointerEvent('pointerup', {
						bubbles: true,
						isPrimary: true,
						button: 0,
						pointerId: 1,
					}),
				)
				this.#action.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
				// Yield one macrotask so FormBinding's zero-millisecond press-settlement timer runs.
				await waitForDelay()
				if ((starting === 'pressing' || starting === 'deferred') && !emailBefore) {
					this.#state = 'deferred'
					return 'deferred'
				}
				return 'ignored'
			}
			case 'focusin': {
				const emailBefore = this.#fixture.document.touched.has('email')
				this.#note.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
				if (
					starting === 'deferred' &&
					!emailBefore &&
					this.#fixture.document.touched.has('email')
				) {
					this.#state = 'bound'
					return 'applied'
				}
				return 'ignored'
			}
			case 'submit': {
				this.#fixture.element.requestSubmit()
				if (starting === 'destroyed') return 'ignored'
				if (starting === 'busy') {
					const [first] = this.#errors.calls
					return isFormBindingError(first?.[0]) && first[0].code === 'PENDING'
						? 'refused'
						: 'ignored'
				}
				if (this.#submissions.count === 1 && this.#fixture.document.pending !== undefined) {
					this.#state = 'busy'
					return 'submitted'
				}
				return 'rejected'
			}
			case 'reset': {
				const plain = readNativeInput(this.#fixture.element, 'plain')
				plain.value = 'edited'
				this.#fixture.element.reset()
				if (starting === 'destroyed' || this.#clears.count === 0) return 'ignored'
				if (plain.value !== 'default') return 'cleared'
				this.#state = 'bound'
				return 'reset'
			}
			case 'refresh': {
				this.#note.value = 'stale-dom'
				this.#binding.refresh()
				return starting === 'destroyed' || this.#renders.count === 0 ? 'ignored' : 'projected'
			}
			case 'destroy': {
				if (starting === 'destroyed') {
					this.#binding.destroy()
					return 'ignored'
				}
				this.#binding.destroy()
				this.#state = 'destroyed'
				return 'released'
			}
		}
	}

	destroy(): void {
		this.#binding.destroy()
		this.#fixture.destroy()
	}
}

/** Creates a fresh {@link BrowserScenarioHarness}. */
export function createBrowserScenarioHarness(options?: {
	readonly defer?: boolean
}): BrowserScenarioHarness {
	return new BrowserScenarioHarness(options)
}

/** Drives one real `FormBinding` subject in the browser and returns its observed `MatrixCase`. */
export async function driveBrowserMatrixCase(subject: MatrixSubject): Promise<MatrixCase> {
	const from = readBindingState(String(subject.from))
	const event = readBindingEvent(String(subject.event))
	const valid = subject.valid === 'yes'
	const defer = subject.defer === 'yes'
	const harness = createBrowserScenarioHarness({ defer })
	try {
		await harness.arrange(from, valid)
		const outcome = await harness.act(event)
		return {
			label: `${from}/${event}/valid=${String(subject.valid)}/defer=${String(subject.defer)}`,
			subject,
			observed: { to: harness.state, outcome },
		}
	} finally {
		harness.destroy()
	}
}

/** Drives a population of `FormBinding` subjects sequentially in the browser. */
export async function collectBrowserMatrixCases(
	subjects: readonly MatrixSubject[],
): Promise<readonly MatrixCase[]> {
	const cases: MatrixCase[] = []
	for (const subject of subjects) {
		cases.push(await driveBrowserMatrixCase(subject))
	}
	return cases
}

/** Builds typed `StateScenario` transitions covering `FormBinding` synchronization paths. */
export function buildBrowserStateScenarios(): ReadonlyArray<
	StateScenario<BindingLifecycleState, BindingLifecycleEvent, BrowserScenarioHarness>
> {
	return [
		{
			transition: {
				name: 'bound enters pressing on primary pointerdown when defer is enabled',
				from: 'bound',
				event: 'pointerdown',
				to: 'pressing',
			},
			arrange: (harness) => harness.arrange('bound', false),
			act: async (harness) => {
				await harness.act('pointerdown')
			},
			assert: (harness, to) => {
				if (harness.state !== to) throw new Error('Expected binding to enter pressing')
			},
		},
		{
			transition: {
				name: 'pressing enters deferred when blur occurs and click is prevented',
				from: 'pressing',
				event: 'release-prevented',
				to: 'deferred',
			},
			arrange: (harness) => harness.arrange('pressing', false),
			act: async (harness) => {
				await harness.act('release-prevented')
			},
			assert: (harness, to) => {
				if (harness.state !== to || harness.document.touched.has('email')) {
					throw new Error('Expected binding to hold deferred touch')
				}
			},
		},
		{
			transition: {
				name: 'deferred flushes touch and returns to bound on focusin',
				from: 'deferred',
				event: 'focusin',
				to: 'bound',
			},
			arrange: (harness) => harness.arrange('deferred', false),
			act: async (harness) => {
				await harness.act('focusin')
			},
			assert: (harness, to) => {
				if (harness.state !== to || !harness.document.touched.has('email')) {
					throw new Error('Expected focusin to flush deferred touch and return to bound')
				}
			},
		},
		{
			transition: {
				name: 'bound enters busy on valid submit',
				from: 'bound',
				event: 'submit',
				to: 'busy',
			},
			arrange: (harness) => harness.arrange('bound', true),
			act: async (harness) => {
				await harness.act('submit')
			},
			assert: (harness, to) => {
				if (harness.state !== to || harness.document.pending === undefined) {
					throw new Error('Expected valid submit to enter busy')
				}
			},
		},
		{
			transition: {
				name: 'busy returns to bound on reset',
				from: 'busy',
				event: 'reset',
				to: 'bound',
			},
			arrange: (harness) => harness.arrange('busy', true),
			act: async (harness) => {
				await harness.act('reset')
			},
			assert: (harness, to) => {
				if (harness.state !== to || harness.document.pending !== undefined) {
					throw new Error('Expected reset to clear pending submission and return to bound')
				}
			},
		},
		{
			transition: {
				name: 'bound releases resources into terminal destroyed',
				from: 'bound',
				event: 'destroy',
				to: 'destroyed',
			},
			arrange: (harness) => harness.arrange('bound', false),
			act: async (harness) => {
				await harness.act('destroy')
			},
			assert: (harness, to) => {
				if (harness.state !== to || !harness.binding.destroyed) {
					throw new Error('Expected destroy to enter terminal destroyed state')
				}
			},
		},
	]
}

function readBindingState(name: string): BindingLifecycleState {
	switch (name) {
		case 'bound':
		case 'pressing':
		case 'deferred':
		case 'busy':
		case 'destroyed':
			return name
		default:
			throw new Error(`Unknown binding state: ${name}`)
	}
}

function readBindingEvent(name: string): BindingLifecycleEvent {
	switch (name) {
		case 'input':
		case 'blur':
		case 'pointerdown':
		case 'release-commit':
		case 'release-prevented':
		case 'focusin':
		case 'submit':
		case 'reset':
		case 'refresh':
		case 'destroy':
			return name
		default:
			throw new Error(`Unknown binding event: ${name}`)
	}
}

function buildProjectionControl(subject: MatrixSubject): string {
	const control = String(subject.control)
	const population = String(subject.population)
	const constraint = String(subject.constraint)
	const value = String(subject.value)
	const enablement = String(subject.enablement)
	const association = String(subject.association)
	const moment = String(subject.moment)
	const formAttr = association === 'external' ? ' form="projection-form"' : ''
	const disabledAttr = enablement === 'disabled-control' ? ' disabled' : ''
	const nameAttr = association === 'nameless' ? '' : ' name="answer"'
	const unanswered =
		(constraint === 'required' && value === 'default') ||
		value === 'blank-option' ||
		value === 'blank-text'

	if (control === 'empty' || population === 'empty') return '<button type="submit">Send</button>'
	if (population === 'duplicate')
		return `<input${nameAttr}${formAttr}><input${nameAttr}${formAttr}>`
	if (population === 'mixed')
		return `<input type="checkbox"${nameAttr} value="a"${formAttr}><input type="hidden"${nameAttr} value="0"${formAttr}>`
	if (population === 'duplicate-choice')
		return `<input type="radio"${nameAttr} value="same"${formAttr}><input type="radio"${nameAttr} value="same"${formAttr}>`
	if (control === 'output')
		return `<input name="companion" value="ok"><output${nameAttr}${formAttr}>42</output>`
	if (control === 'button')
		return `<input name="companion" value="ok"><button type="submit"${nameAttr}${formAttr}>Send</button>`
	if (association === 'nameless') {
		const attrs =
			constraint === 'required'
				? ' required'
				: constraint === 'bound'
					? ' type="number" min="5"'
					: constraint === 'step'
						? ' type="number" step="2"'
						: constraint === 'pattern'
							? ' pattern="[A-Z]+"'
							: ''
		return `<input name="companion" value="ok"><input${attrs}${disabledAttr}${formAttr}>`
	}

	const requiredAttr = constraint === 'required' ? ' required' : ''
	const extra =
		constraint === 'bound'
			? ' min="10" value="5"'
			: constraint === 'step'
				? ' min="0" step="2" value="3"'
				: constraint === 'pattern'
					? ' pattern="[A-Z]+" value="lower"'
					: constraint === 'type'
						? ' value="not-an-email"'
						: ''

	switch (control) {
		case 'month':
			return `<input type="month"${nameAttr}${formAttr}>`
		case 'week':
			return `<input type="week"${nameAttr}${formAttr}>`
		case 'text':
			return `<label>Text<input type="text"${nameAttr}${unanswered || extra !== '' ? '' : ' value="Ada"'}${extra}${requiredAttr}${disabledAttr}${formAttr}></label>`
		case 'search':
			return `<input type="search"${nameAttr}${unanswered ? '' : ' value="Ada"'}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'email':
			return `<input type="email"${nameAttr}${unanswered || extra !== '' ? '' : ' value="ada@example.test"'}${extra}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'url':
			return `<input type="url"${nameAttr}${unanswered ? '' : ' value="https://example.test"'}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'tel':
			return `<input type="tel"${nameAttr}${unanswered ? '' : ' value="555-0100"'}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'password':
			return `<input type="password"${nameAttr}${unanswered ? '' : ' value="secret"'}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'revealed-password':
			return `<input type="text" autocomplete="current-password"${nameAttr}${unanswered ? '' : ' value="secret"'}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'number':
			return `<input type="number"${nameAttr}${unanswered || extra !== '' ? '' : ' value="42"'}${extra}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'range':
			return `<input type="range"${nameAttr} value="40"${requiredAttr}${disabledAttr}${formAttr}>`
		case 'date':
			return `<input type="date"${nameAttr}${unanswered ? '' : ' value="2026-08-15"'}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'time':
			return `<input type="time"${nameAttr}${unanswered ? '' : ' value="09:30"'}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'datetime-local':
			return `<input type="datetime-local"${nameAttr}${unanswered ? '' : ' value="2026-08-15T09:30"'}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'color':
			return `<input type="color"${nameAttr} value="#336699"${requiredAttr}${disabledAttr}${formAttr}>`
		case 'textarea':
			return `<textarea${nameAttr}${requiredAttr}${disabledAttr}${formAttr}>${unanswered ? '' : 'First line'}</textarea>`
		case 'select-single':
			return moment === 'options-added'
				? `<select${nameAttr}${requiredAttr}${disabledAttr}${formAttr}></select>`
				: value === 'blank-option' || unanswered
					? `<select${nameAttr}${requiredAttr}${disabledAttr}${formAttr}><option value="">Choose</option><option value="a">A</option></select>`
					: `<select${nameAttr}${requiredAttr}${disabledAttr}${formAttr}><option value="">Choose</option><option value="a" selected>A</option><option value="b">B</option></select>`
		case 'select-multiple':
			return moment === 'options-added'
				? `<select multiple${nameAttr}${requiredAttr}${disabledAttr}${formAttr}></select>`
				: `<select multiple${nameAttr}${requiredAttr}${disabledAttr}${formAttr}><option value="a"${unanswered ? '' : ' selected'}>A</option><option value="b">B</option></select>`
		case 'checkbox':
			return population === 'group'
				? `<fieldset><legend>Topics</legend><label><input type="checkbox"${nameAttr} value="a"${unanswered ? '' : ' checked'}${requiredAttr}${disabledAttr}${formAttr}>A</label><label><input type="checkbox"${nameAttr} value="b"${disabledAttr}${formAttr}>B</label></fieldset>`
				: `<input type="checkbox"${nameAttr}${unanswered ? '' : ' checked'}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'radio':
			return `<fieldset><legend>Plan</legend><label><input type="radio"${nameAttr} value="a"${unanswered ? '' : ' checked'}${requiredAttr}${disabledAttr}${formAttr}>A</label><label><input type="radio"${nameAttr} value="b"${disabledAttr}${formAttr}>B</label></fieldset>`
		case 'hidden':
			return `<input type="hidden"${nameAttr}${unanswered ? '' : ' value="tok"'}${requiredAttr}${disabledAttr}${formAttr}>`
		case 'file':
			return `<input type="file"${nameAttr} multiple accept="image/png, .jpg"${requiredAttr}${disabledAttr}${formAttr}>`
		default:
			throw new Error(`Unknown projection control: ${control}`)
	}
}

function wrapProjectionMarkup(inner: string, subject: MatrixSubject): string {
	const enablement = String(subject.enablement)
	const association = String(subject.association)
	const wrapped =
		enablement === 'disabled-fieldset'
			? `<fieldset disabled>${inner}</fieldset>`
			: enablement === 'first-legend'
				? `<fieldset disabled><legend>${inner}</legend><input name="other" value="x"></fieldset>`
				: enablement === 'inert-ancestor'
					? `<div inert>${inner}</div>`
					: inner
	return association === 'external'
		? `<form id="projection-form"></form>${wrapped}`
		: `<form id="projection-form">${wrapped}</form>`
}

/** Drives one real `readForm` + `createForm` + `createFormBinding` subject in the browser. */
export async function driveProjectionCase(subject: MatrixSubject): Promise<MatrixCase> {
	const label = Object.values(subject).join('/')
	const markup = wrapProjectionMarkup(buildProjectionControl(subject), subject)
	const fixture = createMarkupForm(markup)
	try {
		const targetControl = Array.from(fixture.element.elements).find(
			(entry) => isFormControl(entry) && entry.name === 'answer',
		)
		if (subject.constraint === 'custom' && isFormControl(targetControl))
			targetControl.setCustomValidity('Authored refusal')
		if (subject.value === 'edited' && isFormControl(targetControl)) {
			if (targetControl instanceof HTMLInputElement && targetControl.type === 'checkbox')
				targetControl.checked = true
			else targetControl.value = 'Grace'
		}
		if (subject.value === 'emptied') {
			for (const entry of Array.from(fixture.element.elements)) {
				if (!isFormControl(entry) || entry.name !== 'answer') continue
				if (entry instanceof HTMLSelectElement) entry.selectedIndex = -1
				else if (
					entry instanceof HTMLInputElement &&
					(entry.type === 'checkbox' || entry.type === 'radio')
				)
					entry.checked = false
				else entry.value = ''
			}
		}
		if (subject.value === 'blank-text' && targetControl instanceof HTMLTextAreaElement)
			targetControl.value = '   '
		if (subject.value === 'bad' && targetControl instanceof HTMLInputElement) {
			targetControl.value = ''
			await userEvent.click(targetControl)
			await userEvent.keyboard('-')
			if (!targetControl.validity.badInput) throw new Error('Expected native numeric badInput')
		}

		const beforeHTML = fixture.host.innerHTML
		const beforeState = readNativeState(fixture.element)
		const read = attempt(() => readForm(fixture.element))
		if (!read.success) {
			if (!isFormBindingError(read.error) || read.error.code !== 'CONTROL') throw read.error
			if (fixture.host.innerHTML !== beforeHTML)
				throw new Error('Refused readForm mutated the page')
			return {
				label,
				subject,
				observed: {
					result: 'refused',
					field: 'absent',
					required: 'absent',
					answer: 'absent',
					bound: 'absent',
				},
			}
		}

		const projection = read.value
		const faults = auditSchema(projection.schema)
		if (faults.length > 0) throw new Error(`auditSchema failed: ${faults.join('; ')}`)
		for (const [name, entry] of Object.entries(projection.values)) {
			const declared = projection.schema.fields.find((field) => field.name === name)
			if (declared === undefined || !matchesField(declared, entry))
				throw new Error(`Value for "${name}" failed matchesField`)
		}

		const declared = projection.schema.fields.find((field) => field.name === 'answer')
		if (declared === undefined) {
			return {
				label,
				subject,
				observed: {
					result: 'skipped',
					field: 'absent',
					required: 'absent',
					answer: 'absent',
					bound: 'absent',
				},
			}
		}

		const model = createForm(projection.schema, { values: projection.values })
		const bindingErrors = createRecorder<readonly [unknown]>()
		const submissions = createRecorder<readonly [FormSubmission, HTMLElement | undefined]>()
		const binding = createFormBinding(fixture.element, model, {
			on: { error: bindingErrors.handler, submit: submissions.handler },
		})
		try {
			const controlErrors = bindingErrors.calls.filter(
				([error]) => isFormBindingError(error) && error.code === 'CONTROL',
			)
			if (controlErrors.length > 0) throw new Error('Binding raised CONTROL error')

			const afterState = readNativeState(fixture.element)
			const unchanged =
				subject.value === 'bad'
					? isFormControl(targetControl) &&
						targetControl.value === '' &&
						!Object.hasOwn(model.values, 'answer')
					: JSON.stringify(beforeState) === JSON.stringify(afterState)
			const hasAnswer = Object.hasOwn(projection.values, 'answer')
			const answerValue = hasAnswer ? projection.values.answer : undefined
			const emptyAnswer = !hasAnswer || (Array.isArray(answerValue) && answerValue.length === 0)
			const answer =
				subject.value === 'emptied' || subject.value === 'bad'
					? emptyAnswer && unchanged
						? 'empty'
						: 'unexpected'
					: subject.value === 'blank-option' || subject.value === 'blank-text'
						? emptyAnswer && !Object.hasOwn(model.values, 'answer')
							? 'empty'
							: 'unexpected'
						: subject.value === 'edited'
							? hasAnswer && unchanged
								? 'preserved'
								: 'lost'
							: unchanged
								? 'default'
								: 'changed'

			if (subject.moment === 'added-known') {
				const extra = document.createElement('input')
				extra.type = 'checkbox'
				extra.name = 'answer'
				extra.value = 'c'
				fixture.element.append(extra)
				binding.refresh()
			} else if (subject.moment === 'removed' && isFormControl(targetControl)) {
				targetControl.remove()
				binding.refresh()
			} else if (
				subject.moment === 'attribute-changed' &&
				targetControl instanceof HTMLInputElement
			) {
				targetControl.type = 'password'
				binding.refresh()
			} else if (subject.moment === 'options-added' && targetControl instanceof HTMLSelectElement) {
				const option = document.createElement('option')
				option.value = 'added'
				option.text = 'Added'
				option.selected = true
				targetControl.append(option)
				targetControl.dispatchEvent(new Event('change', { bubbles: true }))
				binding.refresh()
			}

			const lateControlErrors = bindingErrors.calls.filter(
				([error]) => isFormBindingError(error) && error.code === 'CONTROL',
			)
			if (lateControlErrors.length > 0) throw new Error('Binding raised CONTROL error after change')

			const bound = readBoundOutcome(fixture.element, model, submissions)

			return {
				label,
				subject,
				observed: {
					result: 'field',
					field: declared.control,
					required: declared.rule?.required === true ? 'yes' : 'no',
					answer,
					bound,
				},
			}
		} finally {
			binding.destroy()
			model.destroy()
		}
	} finally {
		fixture.destroy()
	}
}

/** Drives a population of projection matrix subjects sequentially in the browser. */
export async function collectProjectionCases(
	subjects: readonly MatrixSubject[],
): Promise<readonly MatrixCase[]> {
	const cases: MatrixCase[] = []
	for (const subject of subjects) {
		cases.push(await driveProjectionCase(subject))
	}
	return cases
}

/** Lists every value the unread edit rows of `tests/fixtures/matrices/projection.md` name. */
export const EDIT_AXES: Readonly<Record<string, readonly string[]>> = Object.freeze({
	moment: Object.freeze(['click', 'input', 'script']),
	edit: Object.freeze([
		'click',
		'label',
		'unrendered',
		'key',
		'drag',
		'pick',
		'excess',
		'assignment',
	]),
	change: Object.freeze(['text', 'class', 'fieldset', 'control']),
	follow: Object.freeze([
		'idle',
		'refresh',
		'clear',
		'accept',
		'reset',
		'undo',
		'prevent',
		'submit',
	]),
})

/** Builds one unread edit subject over the plain projection subject of its control. */
export function createEditSubject(
	control: string,
	population: string,
	edit: string,
	overrides?: Readonly<Partial<Record<string, string>>>,
): MatrixSubject {
	return Object.freeze({
		...createProjectionSubject({ control, population, moment: 'input' }),
		edit,
		change: 'text',
		follow: 'idle',
		...overrides,
	})
}

const CHOICE_EDITS: ReadonlyArray<readonly [string, string, string]> = Object.freeze(
	[
		['checkbox', 'one'],
		['checkbox', 'group'],
		['radio', 'group'],
	].flatMap(([control = '', population = '']) =>
		['click', 'label', 'unrendered', 'key'].map(
			(edit) => [control, population, edit] satisfies readonly [string, string, string],
		),
	),
)

const VALUE_EDITS: ReadonlyArray<readonly [string, string, string]> = Object.freeze([
	['text', 'one', 'key'],
	['email', 'one', 'key'],
	['password', 'one', 'key'],
	['textarea', 'one', 'key'],
	['number', 'one', 'key'],
	['range', 'one', 'key'],
	['range', 'one', 'click'],
	['range', 'one', 'drag'],
	['date', 'one', 'key'],
	['time', 'one', 'key'],
	['datetime-local', 'one', 'key'],
	['select-single', 'one', 'key'],
	['select-multiple', 'one', 'click'],
	['select-multiple', 'one', 'key'],
	['file', 'one', 'pick'],
])

const FOLLOW_EDITS: ReadonlyArray<readonly [string, string, string]> = Object.freeze([
	['text', 'one', 'key'],
	['range', 'one', 'key'],
	['select-single', 'one', 'key'],
	['select-multiple', 'one', 'click'],
	['checkbox', 'one', 'click'],
	['checkbox', 'group', 'unrendered'],
	['radio', 'group', 'click'],
	['file', 'one', 'pick'],
])

/** Lists every driven unread edit subject of `tests/fixtures/matrices/projection.md`. */
export const EDIT_SUBJECTS: readonly MatrixSubject[] = Object.freeze([
	...[...CHOICE_EDITS, ...VALUE_EDITS].map((edit) => createEditSubject(...edit)),
	...CHOICE_EDITS.map((edit) => createEditSubject(...edit, { moment: 'click' })),
	...FOLLOW_EDITS.flatMap((edit) => [
		...['class', 'fieldset'].map((change) => createEditSubject(...edit, { change })),
		...['refresh', 'clear', 'accept', 'reset', 'undo'].map((follow) =>
			createEditSubject(...edit, { follow }),
		),
	]),
	// Chromium reports a `change` event as a page removes an edited text input, so the document reads it.
	...FOLLOW_EDITS.filter(([control]) => control !== 'text').map((edit) =>
		createEditSubject(...edit, { change: 'control' }),
	),
	...CHOICE_EDITS.map((edit) => createEditSubject(...edit, { moment: 'click', follow: 'prevent' })),
	...FOLLOW_EDITS.map(([control, population]) =>
		createEditSubject(control, population, 'assignment', { moment: 'script' }),
	),
	...['idle', 'refresh', 'clear', 'reset', 'submit'].map((follow) =>
		createEditSubject('file', 'one', 'excess', { follow }),
	),
])

/** Clicks one named control of a card form and fills the form through the autofill of Chromium. */
export async function fillNativeCard(control: HTMLInputElement): Promise<void> {
	// Chromium fills a form that a person has touched.
	await userEvent.click(control)
	const session = cdp()
	const { frameTree } = await session.send('Page.getFrameTree')
	const owner = requireValue(
		frameTree.childFrames?.find((child) => child.frame.url === location.href),
	)
	// A search reads the nodes of a document that this session requested.
	await session.send('DOM.getDocument')
	const { searchId, resultCount } = await session.send('DOM.performSearch', {
		query: `input[name="${control.name}"]`,
	})
	if (resultCount !== 1) throw new Error(`Found ${resultCount} controls named ${control.name}`)
	const { nodeIds } = await session.send('DOM.getSearchResults', {
		searchId,
		fromIndex: 0,
		toIndex: 1,
	})
	const { node } = await session.send('DOM.describeNode', { nodeId: requireValue(nodeIds[0]) })
	await session.send('Autofill.trigger', {
		fieldId: node.backendNodeId,
		frameId: owner.frame.id,
		card: {
			number: '4111111111111111',
			name: 'Ada',
			expiryMonth: '12',
			expiryYear: '2030',
			cvc: '123',
		},
	})
}

/** Edits the last control of a group as a person does, or by a silent assignment of a script. */
export async function performNativeEdit(
	controls: readonly FormControl[],
	edit: string,
): Promise<void> {
	const first = requireValue(controls[0])
	const control = requireValue(controls.at(-1))
	const type = control instanceof HTMLInputElement ? control.type : control.localName
	switch (edit) {
		case 'click':
			await userEvent.click(
				control instanceof HTMLSelectElement ? requireValue(control.options[1]) : control,
			)
			return
		case 'label':
		case 'unrendered':
			await userEvent.click(requireValue(control.labels?.[0]?.querySelector('b')))
			return
		case 'key':
			if (type === 'radio') first.focus()
			else control.focus()
			await userEvent.keyboard(
				new Map([
					['checkbox', '[Space]'],
					['radio', '{ArrowDown}'],
					['range', '{ArrowRight}'],
					['date', '{ArrowUp}'],
					['time', '{ArrowUp}'],
					['datetime-local', '{ArrowUp}'],
					['select', '{ArrowDown}'],
				]).get(type) ?? '{End}7',
			)
			return
		case 'drag':
			await userEvent.dragAndDrop(control, control, {
				sourcePosition: { x: 4, y: 8 },
				targetPosition: { x: 100, y: 8 },
			})
			return
		case 'pick':
			await userEvent.upload(control, ['package.json', 'README.md'])
			return
		case 'excess':
			await userEvent.upload(
				control,
				Array.from({ length: 1025 }, () => 'package.json'),
			)
			return
		case 'assignment':
			if (control instanceof HTMLInputElement && ['checkbox', 'radio'].includes(type))
				control.checked = !control.checked
			else if (control instanceof HTMLInputElement && type === 'file') {
				const files = new DataTransfer()
				files.items.add(new File(['a'], 'manifest.pdf'))
				control.files = files.files
			} else if (control instanceof HTMLSelectElement)
				control.selectedIndex = control.multiple ? 1 : 2
			else control.value = '7'
			return
		default:
			throw new Error(`Unknown edit: ${edit}`)
	}
}

const EDIT_MARKUP =
	'<fieldset disabled><input name="extra"></fieldset><input name="other"><p>Before</p>'

/** Owns one bound form whose page changes the DOM before the document reads an edit. */
export class EditHarness {
	readonly #subject: MatrixSubject
	readonly #fixture: MarkupFormFixture
	readonly #controls: readonly FormControl[]
	readonly #field: FormField
	readonly #initial: FieldValue | undefined
	readonly #document: FormInterface
	readonly #binding: FormBindingInterface
	readonly #receipt: FormPreparationResult | undefined
	readonly #before: string
	readonly #changes = createRecorder<readonly [edited: boolean]>()
	readonly #errors = createRecorder<readonly [unknown]>()
	readonly #submissions = createRecorder<readonly [FormSubmission, HTMLElement | undefined]>()

	constructor(subject: MatrixSubject) {
		this.#subject = subject
		this.#fixture = createMarkupForm(
			`<form>${buildProjectionControl(subject)}${EDIT_MARKUP}</form>`,
		)
		this.#controls = this.#read()
		const target = requireValue(this.#controls.at(-1))
		if (target.labels?.length === 0) {
			const label = document.createElement('label')
			target.id = 'edit-target'
			label.htmlFor = target.id
			target.after(label)
		}
		const text = document.createElement('b')
		text.textContent = 'Pick'
		requireValue(target.labels?.[0]).append(text)
		if (subject.edit === 'unrendered') target.style.display = 'none'
		const projection = readForm(this.#fixture.element)
		this.#field = requireValue(projection.schema.fields.find((field) => field.name === 'answer'))
		this.#initial = projection.values.answer
		this.#document = createForm(projection.schema, { values: projection.values })
		this.#binding = createFormBinding(this.#fixture.element, this.#document, {
			on: { error: this.#errors.handler, submit: this.#submissions.handler },
		})
		this.#receipt = subject.follow === 'accept' ? this.#document.prepare() : undefined
		this.#before = JSON.stringify(readNativeState(this.#fixture.element))
		if (subject.moment !== 'script')
			this.#fixture.host.addEventListener(String(subject.moment), (event) => this.#change(event))
	}

	get field(): FormField {
		return this.#field
	}

	/** Performs the edit and lets each page change and each read of the document settle. */
	async act(): Promise<void> {
		// A later task lets the observer report the markup of this fixture before the edit.
		await waitForDelay()
		await performNativeEdit(this.#controls, String(this.#subject.edit))
		if (this.#subject.moment === 'script') this.#change()
		await waitForDelay()
		if (this.#subject.follow === 'submit') this.#fixture.element.requestSubmit()
		if (this.#changes.calls[0]?.[0] !== true)
			throw new Error(`No page change overtook the edit: ${JSON.stringify(this.#subject)}`)
	}

	/** Reports whose state the controls show and whether the document holds it. */
	observe(): string {
		const shown = attempt(() => readFormControls(this.#field, this.#read()))
		const answer = this.#document.values.answer
		const unread = this.#matches(answer, this.#initial)
		if (!shown.success)
			return unread && this.#errors.count > 0 && this.#submissions.count === 0 ? 'refused' : 'lost'
		if (this.#matches(shown.value, answer)) return unread ? 'answer' : 'edit'
		return unread ? 'unread' : 'lost'
	}

	destroy(): void {
		this.#binding.destroy()
		this.#document.destroy()
		this.#fixture.destroy()
	}

	#read(): readonly FormControl[] {
		return Array.from(this.#fixture.element.elements)
			.filter(isFormControl)
			.filter((control) => control.name === 'answer')
	}

	#matches(left: FieldValue | undefined, right: FieldValue | undefined): boolean {
		return left === undefined || right === undefined ? left === right : matchesValue(left, right)
	}

	#change(event?: Event): void {
		// The click of a label runs before the click of its control.
		if (event?.target instanceof Element && event.target.closest('input,select,textarea') === null)
			return
		const element = this.#fixture.element
		this.#changes.handler(JSON.stringify(readNativeState(element)) !== this.#before)
		const paragraph = requireValue(element.querySelector('p'))
		switch (this.#subject.change) {
			case 'text':
				paragraph.textContent = `Edited ${this.#changes.count}`
				break
			case 'class':
				paragraph.classList.toggle('edited')
				break
			case 'fieldset':
				for (const fieldset of element.querySelectorAll('fieldset')) fieldset.disabled = false
				break
			case 'control':
				for (const control of this.#controls) control.replaceWith(control.cloneNode(true))
				break
			default:
				throw new Error(`Unknown change: ${String(this.#subject.change)}`)
		}
		switch (this.#subject.follow) {
			case 'refresh':
				this.#binding.refresh()
				break
			case 'clear':
				this.#document.clear()
				break
			case 'accept':
				if (this.#receipt?.success === true) this.#document.accept(this.#receipt.value)
				break
			case 'reset':
				element.reset()
				break
			case 'undo':
				resetFormControls(this.#controls)
				break
			case 'prevent':
				event?.preventDefault()
				break
		}
	}
}

/** Drives one edit that a page change overtakes before the document reads it. */
export async function driveEditCase(subject: MatrixSubject): Promise<MatrixCase> {
	const harness = new EditHarness(subject)
	try {
		await harness.act()
		return {
			label: Object.values(subject).join('/'),
			subject,
			observed: {
				result: 'field',
				field: harness.field.control,
				required: harness.field.rule?.required === true ? 'yes' : 'no',
				answer: 'default',
				stands: harness.observe(),
			},
		}
	} finally {
		harness.destroy()
	}
}

/** Drives a population of unread edit subjects sequentially in the browser. */
export async function collectEditCases(
	subjects: readonly MatrixSubject[],
): Promise<readonly MatrixCase[]> {
	const cases: MatrixCase[] = []
	for (const subject of subjects) {
		cases.push(await driveEditCase(subject))
	}
	return cases
}

function readBoundOutcome(
	element: HTMLFormElement,
	model: FormInterface,
	submissions: RecorderInterface<readonly [FormSubmission, HTMLElement | undefined]>,
): string {
	if (model.disabled.has('answer')) return 'excluded'
	element.requestSubmit()
	if (submissions.count === 1) return 'active'
	return model.errors.some((error) => error.field === 'answer')
		? 'document-refusal'
		: 'native-refusal'
}
