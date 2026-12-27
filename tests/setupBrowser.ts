import type { FormBindingInterface, FormControl } from '@src/browser'
import type {
	FieldValue,
	FormField,
	FormInterface,
	FormSchema,
	FormSubmission,
	FormValues,
} from '@src/core'
import type { MatrixCase, MatrixSubject, RecorderInterface, StateScenario } from '@orkestrel/test'
import type { BindingLifecycleEvent, BindingLifecycleState } from './setup.js'
import { createFormBinding, isFormBindingError, isFormControl } from '@src/browser'
import { createForm } from '@src/core'
import { createRecorder, requireValue, waitForDelay } from '@orkestrel/test'

export interface NativeFormFixture {
	readonly host: HTMLDivElement
	readonly element: HTMLFormElement
	readonly document: FormInterface
	readonly binding: FormBindingInterface
	destroy(): void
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
