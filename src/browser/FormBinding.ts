import type { EmitterInterface } from '@orkestrel/emitter'
import type { FieldError, FieldValue, FormField, FormInterface, FormSubmission } from '@src/core'
import type {
	FormBindingAttribute,
	FormBindingEventMap,
	FormBindingInterface,
	FormBindingOptions,
	FormBindingValidity,
	FormControl,
} from './types.js'
import { attempt } from '@orkestrel/contract'
import { Emitter } from '@orkestrel/emitter'
import { extractChanges, matchesValue } from '@src/core'
import { FormBindingError, isFormBindingError } from './errors.js'
import {
	matchesFormControls,
	matchesNativeNumber,
	readFormControls,
	readNativeMessages,
	resetFormControls,
} from './helpers.js'
import { isFormControl } from './validators.js'

/** Implements a controlled native form over a borrowed document. */
export class FormBinding implements FormBindingInterface {
	readonly #element: HTMLFormElement
	readonly #document: FormInterface
	readonly #options: FormBindingOptions | undefined
	readonly #emitter: Emitter<FormBindingEventMap>
	readonly #observer: MutationObserver
	readonly #listeners = new AbortController()
	readonly #attributes = new Map<Element, Map<string, FormBindingAttribute>>()
	readonly #presented = new Map<FormControl, HTMLElement>()
	readonly #validity = new Map<FormControl, FormBindingValidity>()
	readonly #feedback = new Map<string, HTMLElement>()
	readonly #excluded = new Set<string>()
	readonly #logical = new Set<string>()
	readonly #unreadable = new Set<string>()
	readonly #names = new Map<FormControl, string>()
	readonly #natives = new Map<string, readonly FieldError[]>()
	readonly #states = new Map<FormControl, ReadonlyMap<Element, string | boolean>>()
	readonly #lists = new Map<HTMLSelectElement, HTMLSelectElement>()
	readonly #resets = new Map<HTMLSelectElement, readonly string[]>()
	readonly #deferred = new Set<string>()
	// The fields of clicks still in dispatch, less each field that the document has written over.
	readonly #choices = new Set<string>()

	readonly #refresh = this.#onState.bind(this)
	readonly #fill = this.#onFill.bind(this)
	readonly #disable = this.#onDisable.bind(this)
	readonly #enable = this.#onEnable.bind(this)
	readonly #clear = this.#onClear.bind(this)
	readonly #prepare = this.#onPrepare.bind(this)
	readonly #accept = this.#onAccept.bind(this)
	readonly #abort = this.#onAbort.bind(this)
	readonly #abandon = this.destroy.bind(this)
	#controls: ReadonlyMap<string, readonly FormControl[]> = new Map()
	#summary: HTMLUListElement | undefined
	#summaryText = ''
	#destroyed = false
	#running = false
	#stale = false
	#reading = false
	#excluding: string | undefined
	#changed = false
	#notified = false
	#scheduled = false
	#submitting = false
	// The receipt this binding sent, and the element that held the focus as it left.
	#receipt: FormSubmission | undefined
	#anchor: Element | null = null
	#epoch = 0
	#pointer: number | undefined
	#release: ReturnType<typeof setTimeout> | undefined
	#click: MouseEvent | undefined
	#button: Element | undefined

	/**
	 * Binds existing controls to the supplied document's answers.
	 * @param element - The native form, including its externally associated controls.
	 * @param document - The borrowed answer document.
	 * @param options - Feedback destinations and listeners.
	 * @throws Thrown when controls contradict the schema or native initialization fails.
	 */
	constructor(element: HTMLFormElement, document: FormInterface, options?: FormBindingOptions) {
		this.#element = element
		this.#document = document
		this.#options = options
		this.#emitter = new Emitter<FormBindingEventMap>(options)
		this.#observer = new MutationObserver((records) => this.#onMutation(records))
		for (const name of document.disabled) this.#logical.add(name)
		try {
			this.#controls = this.#discover()
			const signal = this.#listeners.signal
			element.addEventListener('submit', (event) => this.#onSubmit(event), { signal })
			element.addEventListener('reset', (event) => this.#onReset(event), { signal })
			element.ownerDocument.addEventListener('input', (event) => this.#onInput(event), { signal })
			element.ownerDocument.addEventListener('change', (event) => this.#onInput(event), { signal })
			element.ownerDocument.addEventListener('focusout', (event) => this.#onBlur(event), { signal })
			element.ownerDocument.addEventListener('click', (event) => this.#onChoice(event), {
				signal,
				capture: true,
			})
			element.ownerDocument.addEventListener('click', (event) => this.#onClick(event), { signal })
			if (options?.defer) {
				element.ownerDocument.addEventListener('pointerdown', (event) => this.#onPress(event), {
					signal,
					capture: true,
				})
				element.ownerDocument.addEventListener('pointerup', (event) => this.#onRelease(event), {
					signal,
					capture: true,
				})
				element.ownerDocument.addEventListener('pointercancel', (event) => this.#onRelease(event), {
					signal,
					capture: true,
				})
				element.ownerDocument.addEventListener('focusin', () => this.#releaseHeld(), { signal })
				element.ownerDocument.defaultView?.addEventListener('blur', () => this.#finishPress(), {
					signal,
				})
			}
			document.emitter.on('fill', this.#fill)
			document.emitter.on('disable', this.#disable)
			document.emitter.on('enable', this.#enable)
			document.emitter.on('clear', this.#clear)
			document.emitter.on('prepare', this.#prepare)
			document.emitter.on('accept', this.#accept)
			document.emitter.on('abort', this.#abort)
			document.emitter.on('abandon', this.#abandon)
			for (const event of ['touch', 'validate', 'submit'] as const) {
				document.emitter.on(event, this.#refresh)
			}
			this.refresh()
			if (!this.#destroyed) {
				this.#observer.observe(element.ownerDocument, {
					subtree: true,
					childList: true,
					attributes: true,
					attributeFilter: [
						'name',
						'form',
						'id',
						'type',
						'multiple',
						'disabled',
						'required',
						'min',
						'max',
						'step',
						'pattern',
						'minlength',
						'maxlength',
						'value',
						'hidden',
						'inert',
						'style',
						'class',
					],
				})
			}
		} catch (error) {
			this.destroy()
			throw error
		}
	}

	/** Holds the native form. */
	get element(): HTMLFormElement {
		return this.#element
	}
	/** Holds the borrowed answer document. */
	get document(): FormInterface {
		return this.#document
	}
	/** Reports whether the binding released its resources. */
	get destroyed(): boolean {
		return this.#destroyed
	}
	/** Holds the binding's isolated event emitter. */
	get emitter(): EmitterInterface<FormBindingEventMap> {
		return this.#emitter
	}

	/** Imports mounted enabled controls without acknowledging their answers. */
	read(): void {
		this.#import()
	}

	/** Rediscovers controls and projects the document into the native form. */
	refresh(): void {
		if (this.#destroyed) return
		this.#unreadable.clear()
		this.#states.clear()
		this.#choices.clear()
		this.#drain()
	}

	/** Releases owned DOM effects and listeners without destroying the document. */
	destroy(): void {
		if (this.#destroyed) return
		this.#destroyed = true
		this.#observer.disconnect()
		this.#listeners.abort()
		this.#clearPress()
		this.#forget()
		this.#document.emitter.off('fill', this.#fill)
		this.#document.emitter.off('disable', this.#disable)
		this.#document.emitter.off('enable', this.#enable)
		this.#document.emitter.off('clear', this.#clear)
		this.#document.emitter.off('prepare', this.#prepare)
		this.#document.emitter.off('accept', this.#accept)
		this.#document.emitter.off('abort', this.#abort)
		this.#document.emitter.off('abandon', this.#abandon)
		for (const event of ['touch', 'validate', 'submit'] as const) {
			this.#document.emitter.off(event, this.#refresh)
		}
		for (const element of this.#attributes.keys()) this.#restore(element)
		for (const control of this.#validity.keys()) this.#restoreValidity(control)
		for (const node of this.#feedback.values()) node.remove()
		this.#summary?.remove()
		if (this.#document.status === 'editing') {
			for (const name of this.#excluded) {
				if (!this.#logical.has(name)) {
					try {
						this.#document.enable(name)
					} catch (error) {
						this.#emitter.emit('error', error)
					}
				}
			}
		}
		this.#excluded.clear()
		this.#feedback.clear()
		this.#presented.clear()
		this.#names.clear()
		this.#natives.clear()
		this.#states.clear()
		this.#lists.clear()
		this.#resets.clear()
		this.#unreadable.clear()
		this.#logical.clear()
		this.#controls = new Map()
		this.#summary = undefined
		this.#emitter.destroy()
	}

	// A field already reported as unreadable does not refuse the edit of another field.
	#import(edited?: string): void {
		if (this.#destroyed || this.#reading || this.#document.status !== 'editing') return
		const controls = this.#discover()
		const answers = new Map<string, FieldValue | undefined>()
		for (const field of this.#document.schema.fields) {
			const group = controls.get(field.name)
			if (group === undefined || field.locked || this.#logical.has(field.name)) continue
			// A page can still prevent this click, so an event of another field does not read its choice.
			if (edited !== undefined && edited !== field.name && this.#choices.has(field.name)) continue
			const enabled = group.filter((control) => !this.#nativeDisabled(control))
			if (enabled.length === 0) continue
			if (enabled.some((control) => control.validity.badInput)) continue
			const read = attempt(() => readFormControls(field, enabled))
			if (read.success) answers.set(field.name, read.value)
			else if (edited === undefined || edited === field.name || !this.#unreadable.has(field.name)) {
				this.#unreadable.add(field.name)
				this.#onDocument()
				throw read.error
			}
		}
		const before = this.#document.values
		for (const name of answers.keys()) {
			this.#unreadable.delete(name)
			for (const control of controls.get(name) ?? [])
				this.#states.set(control, this.#state(control))
		}
		this.#controls = controls
		this.#reading = true
		try {
			this.#exclusions()
			for (const [name, value] of answers) {
				if (this.#destroyed) break
				const values = this.#document.values
				// A listener that filled this field after the read has the later word.
				if (extractChanges(values, before).has(name)) continue
				const previous = Object.hasOwn(values, name) ? values[name] : undefined
				if (
					previous === undefined || value === undefined
						? previous !== value
						: !matchesValue(previous, value)
				)
					this.#document.fill(name, value)
			}
		} finally {
			this.#reading = false
			if (!this.#destroyed) this.#drain()
		}
	}

	#drain(): void {
		if (this.#destroyed) return
		this.#stale = true
		if (this.#running || this.#reading) return
		this.#running = true
		try {
			for (const _ of [0, 1]) {
				if (!this.#stale || this.#destroyed) break
				this.#stale = false
				this.#changed = false
				this.#controls = this.#discover()
				this.#releaseRemoved()
				this.#exclusions()
				if (this.#destroyed) break
				this.#paint()
				if (!this.#destroyed && (this.#changed || !this.#notified)) {
					this.#notified = true
					this.#emitter.emit('render')
				}
			}
		} catch (error) {
			this.#stale = false
			throw isFormBindingError(error)
				? error
				: new FormBindingError('DOM', 'Native form projection failed', { cause: error })
		} finally {
			this.#running = false
			if (this.#stale && !this.#destroyed && !this.#scheduled) {
				this.#scheduled = true
				queueMicrotask(() => {
					this.#scheduled = false
					if (!this.#destroyed) this.#onDocument()
				})
			}
		}
	}

	#discover(): ReadonlyMap<string, readonly FormControl[]> {
		const groups = new Map<string, FormControl[]>()
		for (const control of Array.from(this.#element.elements)) {
			if (
				!isFormControl(control) ||
				control.form !== this.#element ||
				!this.#document.field(control.name)
			)
				continue
			if (
				control instanceof HTMLInputElement &&
				['submit', 'reset', 'button', 'image'].includes(control.type)
			)
				continue
			const group = groups.get(control.name) ?? []
			group.push(control)
			groups.set(control.name, group)
		}
		for (const field of this.#document.schema.fields) {
			const group = groups.get(field.name)
			if (group !== undefined && !matchesFormControls(field, group)) {
				throw new FormBindingError('CONTROL', `Incompatible controls for "${field.name}"`, {
					field: field.name,
				})
			}
		}
		return groups
	}

	#nativeDisabled(control: FormControl): boolean {
		const owned = this.#attributes.get(control)?.get('disabled')
		if (
			owned !== undefined &&
			control.getAttribute('disabled') === owned.value &&
			owned.original === null
		) {
			// A model-owned disabled attribute cannot become a native exclusion on the next scan.
			const ancestors = control.ownerDocument.createTreeWalker(
				control.getRootNode(),
				NodeFilter.SHOW_ELEMENT,
			)
			ancestors.currentNode = control
			while (true) {
				const ancestor = ancestors.parentNode()
				if (ancestor === null) return false
				if (ancestor instanceof HTMLFieldSetElement && ancestor.disabled) {
					const legend = Array.from(ancestor.children).find(
						(child) => child instanceof HTMLLegendElement,
					)
					if (legend === undefined || !legend.contains(control)) return true
				}
			}
		}
		return control.matches(':disabled')
	}

	#exclusions(): void {
		if (this.#document.status !== 'editing') return
		for (const field of this.#document.schema.fields) {
			if (this.#destroyed) return
			const group = this.#controls.get(field.name)
			const excluded =
				group !== undefined && group.every((control) => this.#nativeDisabled(control))
			if (excluded && !this.#logical.has(field.name) && !this.#excluded.has(field.name)) {
				this.#excluded.add(field.name)
				this.#excluding = field.name
				try {
					this.#document.disable(field.name)
				} finally {
					this.#excluding = undefined
				}
			} else if (!excluded && this.#excluded.delete(field.name) && !this.#logical.has(field.name)) {
				this.#excluding = field.name
				try {
					this.#document.enable(field.name)
				} finally {
					this.#excluding = undefined
				}
			}
		}
	}

	#paint(): void {
		this.#attribute(this.#element, 'novalidate', '')
		this.#attribute(
			this.#element,
			'aria-busy',
			this.#document.pending === undefined ? 'false' : 'true',
		)
		const values = this.#document.values
		// A rule judges the answer, which a refused pick does not show.
		const errors = this.#document.errors.filter((error) => {
			const name = error.field
			if (!this.#unreadable.has(name)) return true
			const rule = this.#document.schema.fields.find((field) => field.name === name)?.rule
			return error.rule === undefined && rule?.custom?.(values[name], values) !== error.message
		})
		for (const field of this.#document.schema.fields) {
			if (this.#destroyed) return
			const group = this.#controls.get(field.name) ?? []
			const held = !field.locked && this.#document.status === 'editing' && this.#edited(group)
			// A page can prevent the click behind a held edit, so the field keeps its earlier native errors.
			// No click leaves bad input, which the browser can leave with no event, or a pick that a read refused.
			const kept =
				held &&
				!this.#unreadable.has(field.name) &&
				!group.some((control) => control.validity.badInput)
			const count = errors.length
			for (const control of group) {
				this.#metadata(field, control)
				// A radio that joins a held group stays as it stands, because its answer unticks the edit.
				if (!held || (!this.#states.has(control) && control.type !== 'radio'))
					this.#value(
						field,
						control,
						Object.hasOwn(values, field.name) ? values[field.name] : undefined,
					)
				else if (!this.#states.has(control)) this.#states.set(control, this.#state(control))
				if (this.#destroyed) return
				this.#restoreValidity(control)
				if (
					!kept &&
					!this.#document.disabled.has(field.name) &&
					!control.validity.valid &&
					control.willValidate
				) {
					const own = field.message === '' ? undefined : field.message
					for (const message of readNativeMessages(control, this.#document.errors, field.message)) {
						if (
							message === own &&
							errors.some((error) => error.field === field.name && error.message === own)
						) {
							continue
						}
						errors.push({ field: field.name, message })
					}
				}
			}
			if (kept) errors.push(...(this.#natives.get(field.name) ?? []))
			else this.#natives.set(field.name, errors.slice(count))
		}
		// A `write` listener can change the map, and an ended element can present another control next.
		for (const [control, presentation] of this.#presented) {
			if (this.#options?.presentations?.get(control) !== presentation)
				this.#releasePresentation(control)
		}
		for (const field of this.#document.schema.fields) {
			if (this.#destroyed) return
			const messages = [
				...new Set(
					errors.filter((error) => error.field === field.name).map((error) => error.message),
				),
			]
			const message = messages.join('\n')
			const visible =
				this.#document.touched.has(field.name) && !this.#document.disabled.has(field.name)
			const group = this.#controls.get(field.name) ?? []
			const feedback =
				this.#feedback.get(field.name) ??
				(group.length > 0 || this.#options?.feedback?.has(field.name)
					? this.#createFeedback(field.name, group)
					: undefined)
			if (feedback !== undefined) {
				if (feedback.textContent !== message) {
					feedback.textContent = message
					this.#changed = true
				}
				if (feedback.hidden !== (!visible || message === '')) {
					feedback.hidden = !visible || message === ''
					this.#changed = true
				}
			}
			for (const control of group) {
				if (message !== '' && !control.validity.customError) {
					this.#validity.set(control, { original: '', value: message })
					control.setCustomValidity(message)
				}
				this.#attribute(control, 'aria-invalid', visible && message !== '' ? 'true' : null)
				if (feedback !== undefined)
					this.#description(control, feedback.id, visible && message !== '')
				const presentation = this.#options?.presentations?.get(control)
				if (presentation !== undefined) {
					this.#presented.set(control, presentation)
					this.#attribute(presentation, 'aria-invalid', visible && message !== '' ? 'true' : null)
					if (feedback !== undefined)
						this.#description(presentation, feedback.id, visible && message !== '')
				}
			}
		}
		this.#paintSummary(
			errors.filter(
				(error) =>
					this.#document.touched.has(error.field) && !this.#document.disabled.has(error.field),
			),
		)
		for (const control of Array.from(this.#element.elements)) {
			if (
				(control instanceof HTMLButtonElement && control.type === 'submit') ||
				(control instanceof HTMLInputElement && ['submit', 'image'].includes(control.type))
			) {
				this.#attribute(
					control,
					'aria-busy',
					this.#document.pending === undefined ? 'false' : 'true',
				)
			}
		}
	}

	#metadata(field: FormField, control: FormControl): void {
		if (
			field.control === 'list' &&
			control instanceof HTMLSelectElement &&
			!this.#lists.has(control)
		) {
			const snapshot = control.cloneNode(true)
			if (snapshot instanceof HTMLSelectElement) {
				for (const [index, option] of Array.from(snapshot.options).entries()) {
					option.selected = control.options[index]?.selected ?? false
				}
				this.#lists.set(control, snapshot)
			}
		}
		if (this.#logical.has(field.name)) this.#attribute(control, 'disabled', '')
		else this.#releaseAttribute(control, 'disabled')
		if (
			field.locked &&
			!(control instanceof HTMLSelectElement) &&
			!(
				control instanceof HTMLInputElement &&
				['radio', 'checkbox', 'file', 'range', 'color'].includes(control.type)
			)
		)
			this.#attribute(control, 'readonly', '')
		if (field.rule?.required && !['confirm', 'checkbox', 'file'].includes(field.control))
			this.#attribute(control, 'required', '')
		if (
			field.control === 'number' ||
			field.control === 'date' ||
			field.control === 'time' ||
			field.control === 'datetime'
		) {
			if (field.rule?.minimum !== undefined && !control.hasAttribute('min'))
				this.#attribute(control, 'min', String(field.rule.minimum))
			if (field.rule?.maximum !== undefined && !control.hasAttribute('max'))
				this.#attribute(control, 'max', String(field.rule.maximum))
			if (
				field.control === 'number' &&
				field.rule?.step !== undefined &&
				!control.hasAttribute('step')
			)
				this.#attribute(control, 'step', String(field.rule.step))
		}
	}

	// Reports a change that the document has not read: a control differs from the state that this binding
	// last wrote or read there.
	#edited(group: readonly FormControl[]): boolean {
		// A picked radio that joins its group unticks the others.
		if (group.some((radio) => !this.#states.has(radio) && radio.matches('[type=radio]:checked')))
			return false
		return group.some((control) => {
			const before = this.#states.get(control)
			if (before === undefined) return false
			const state = this.#state(control)
			const passed = new Set(state.keys()).symmetricDifference(before)
			// The browser picks an option by itself when the page rebuilds the list around an absent pick.
			if (control.type === 'select-one' && passed.size > 0)
				return (
					[...before].some(([option, picked]) => picked && !option.matches(':checked')) &&
					![...passed].some((option) => option.matches(':checked'))
				)
			return [...before].some(
				([element, value]) => state.has(element) && state.get(element) !== value,
			)
		})
	}

	#state(control: FormControl): ReadonlyMap<Element, string | boolean> {
		if (control instanceof HTMLSelectElement)
			return new Map(Array.from(control.options, (option) => [option, option.selected]))
		if (control instanceof HTMLInputElement && ['checkbox', 'radio'].includes(control.type))
			return new Map([[control, control.checked]])
		if (control instanceof HTMLInputElement && control.type === 'file')
			return new Map([
				[control, JSON.stringify(Array.from(control.files ?? [], (file) => file.name))],
			])
		// Bad input leaves the text blank, so it takes a state of its own.
		return new Map([[control, control.validity.badInput || control.value]])
	}

	#value(field: FormField, control: FormControl, value: FieldValue | undefined): void {
		if (control instanceof HTMLInputElement && control.type === 'file') {
			// The browser alone owns bytes. A differing saved name cannot create a FileList.
			const names = Array.from(control.files ?? [], (file) => file.name)
			const refused = names.length > 0 && (value === undefined || !matchesValue(names, value))
			if (refused) control.value = ''
			this.#states.set(control, this.#state(control))
			if (refused) {
				this.#changed = true
				this.#emitter.emit('write', control)
			}
			return
		}
		const projected = this.#project(field, control, value)
		this.#states.set(control, this.#state(control))
		const before = control instanceof HTMLSelectElement ? this.#resets.get(control) : undefined
		if (before !== undefined && control instanceof HTMLSelectElement) this.#resets.delete(control)
		const changed =
			before !== undefined && control instanceof HTMLSelectElement
				? !matchesValue(
						before,
						Array.from(control.selectedOptions, (option) => option.value),
					)
				: projected
		if (changed) {
			this.#changed = true
			this.#emitter.emit('write', control)
		}
	}

	// `crypto.randomUUID` exists on secure origins alone; `crypto.getRandomValues` exists on every origin.
	#identify(prefix: string): string {
		const bytes = crypto.getRandomValues(new Uint8Array(16))
		return `${prefix}-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
	}

	#createFeedback(name: string, group: readonly FormControl[]): HTMLElement {
		const feedback = this.#element.ownerDocument.createElement('span')
		feedback.id = this.#identify('form-feedback')
		feedback.dataset.formFeedback = name
		const destination = this.#options?.feedback?.get(name)
		if (destination !== undefined) destination.append(feedback)
		else (group.at(-1) ?? this.#element).insertAdjacentElement('afterend', feedback)
		this.#feedback.set(name, feedback)
		return feedback
	}

	#project(field: FormField, control: FormControl, value: FieldValue | undefined): boolean {
		if (
			control instanceof HTMLInputElement &&
			(control.type === 'checkbox' || control.type === 'radio')
		) {
			const checked =
				field.control === 'confirm'
					? value === true
					: Array.isArray(value)
						? value.includes(control.value)
						: value === control.value
			const changed = control.checked !== checked
			if (changed) control.checked = checked
			return changed
		}
		if (control instanceof HTMLSelectElement && field.control === 'list')
			return this.#select(control, value)
		if (control instanceof HTMLSelectElement && control.multiple) {
			const desired = new Set(Array.isArray(value) ? value : [])
			const changes = Array.from(control.options).map((option) => {
				const selected = desired.has(option.value)
				const changed = option.selected !== selected
				if (changed) option.selected = selected
				return changed
			})
			return changes.some(Boolean)
		}
		if (matchesNativeNumber(control, value)) return false
		const text = value === undefined ? '' : String(value)
		if (
			control.value === text &&
			!(control instanceof HTMLInputElement && control.validity.badInput)
		)
			return false
		const before = control.value
		const invalid = control.validity.badInput
		control.value = text
		return control.value !== before || invalid
	}

	#select(control: HTMLSelectElement, value: FieldValue | undefined): boolean {
		const candidates = Array.from(control.options).filter((option) => !option.matches(':disabled'))
		const entries = Array.isArray(value) ? value : []
		const desired = new Set(entries)
		const grouped = Map.groupBy(
			candidates.filter((option) => desired.has(option.value)),
			(option) => option.value,
		)
		const available = new Map([...grouped].map(([entry, options]) => [entry, options.values()]))
		const selected: Array<{ readonly option: HTMLOptionElement; readonly changed: boolean }> = []
		for (const entry of entries) {
			const existing = available.get(entry)?.next().value
			const option = existing ?? this.#createOption(control, entry)
			const changed = !option.selected || existing === undefined
			option.selected = true
			selected.push({ option, changed })
		}
		const claimed = new Set(selected.map((selection) => selection.option))
		const remaining = candidates.filter((option) => !claimed.has(option))
		const changes = remaining.map((option) => {
			const changed = option.selected
			option.selected = false
			return changed
		})
		const ordered = Array.from(control.selectedOptions).filter(
			(option) => !option.matches(':disabled'),
		)
		const reordered = selected.some((selection, index) => ordered[index] !== selection.option)
		if (reordered) control.append(...selected.map((selection) => selection.option))
		return reordered || selected.some((selection) => selection.changed) || changes.some(Boolean)
	}

	#createOption(control: HTMLSelectElement, value: string): HTMLOptionElement {
		const option = control.ownerDocument.createElement('option')
		option.value = value
		option.text = value
		control.append(option)
		return option
	}

	#attribute(element: Element, name: string, value: string | null): void {
		const attributes = this.#attributes.get(element) ?? new Map<string, FormBindingAttribute>()
		const previous = attributes.get(name)
		const current = element.getAttribute(name)
		const original =
			previous === undefined || previous.value !== current ? current : previous.original
		if (current !== value) {
			if (value === null) element.removeAttribute(name)
			else element.setAttribute(name, value)
			this.#changed = true
		}
		attributes.set(name, { original, value })
		this.#attributes.set(element, attributes)
	}

	#description(control: HTMLElement, id: string, shown: boolean): void {
		const tokens = (control.getAttribute('aria-describedby') ?? '')
			.split(/\s+/)
			.filter((token) => token !== '' && token !== id)
		if (shown) tokens.push(id)
		this.#attribute(control, 'aria-describedby', tokens.length === 0 ? null : tokens.join(' '))
	}

	#releaseAttribute(element: Element, name: string): void {
		const attributes = this.#attributes.get(element)
		const owned = attributes?.get(name)
		if (owned === undefined) return
		if (element.getAttribute(name) === owned.value) {
			if (owned.original === null) element.removeAttribute(name)
			else element.setAttribute(name, owned.original)
			this.#changed = true
		}
		attributes?.delete(name)
	}

	#restore(element: Element): void {
		for (const name of this.#attributes.get(element)?.keys() ?? [])
			this.#releaseAttribute(element, name)
		this.#removeTokens(element)
		this.#attributes.delete(element)
	}

	// A page edit can fold a feedback ID into the authored value, which its release alone keeps.
	#removeTokens(element: Element): void {
		const ids = new Set([...this.#feedback.values()].map((feedback) => feedback.id))
		const tokens = (element.getAttribute('aria-describedby') ?? '').split(/\s+/)
		if (!tokens.some((token) => ids.has(token))) return
		const kept = tokens.filter((token) => token !== '' && !ids.has(token))
		if (kept.length === 0) element.removeAttribute('aria-describedby')
		else element.setAttribute('aria-describedby', kept.join(' '))
		this.#changed = true
	}

	#releasePresentation(control: FormControl): void {
		const presentation = this.#presented.get(control)
		if (presentation === undefined) return
		// The element can itself be a bound control, whose other attributes are not this projection.
		for (const name of ['aria-invalid', 'aria-describedby', 'id'])
			this.#releaseAttribute(presentation, name)
		this.#removeTokens(presentation)
		this.#presented.delete(control)
	}

	#restoreValidity(control: FormControl): void {
		const owned = this.#validity.get(control)
		if (
			owned !== undefined &&
			control.validity.customError &&
			control.validationMessage === owned.value
		)
			control.setCustomValidity(owned.original)
		this.#validity.delete(control)
	}

	#releaseRemoved(): void {
		const live = new Set([...this.#controls.values()].flat())
		const presentations = new Set<Element | undefined>(
			[...live].map((control) => this.#options?.presentations?.get(control)),
		)
		for (const [control, name] of this.#names) {
			if (!live.has(control) || control.name !== name) {
				if (control instanceof HTMLSelectElement) {
					this.#lists.delete(control)
					this.#resets.delete(control)
				}
				this.#releasePresentation(control)
				this.#restoreValidity(control)
				this.#restore(control)
				this.#names.delete(control)
				this.#states.delete(control)
				// A picked radio takes the edit of its group with it, so the others take the document's answer.
				if (control.matches('[type=radio]:checked'))
					for (const other of this.#controls.get(name) ?? []) this.#states.delete(other)
			}
		}
		for (const control of live) this.#names.set(control, control.name)
		for (const element of this.#attributes.keys()) {
			if (
				!presentations.has(element) &&
				(isFormControl(element) || element instanceof HTMLButtonElement) &&
				element.form !== this.#element
			)
				this.#restore(element)
		}
		for (const [name, feedback] of this.#feedback) {
			if (!this.#controls.has(name) && !this.#options?.feedback?.has(name)) {
				feedback.remove()
				this.#feedback.delete(name)
			}
		}
	}

	#paintSummary(errors: readonly FieldError[]): void {
		const destination = this.#options?.summary
		if (destination === undefined) return
		const targets = errors.map((error) => this.#focusable(error.field))
		for (const target of targets) {
			if (target?.id === '') this.#attribute(target, 'id', this.#identify('form-control'))
		}
		const text = JSON.stringify(
			errors.map((error, index) => [error.field, error.message, targets[index]?.id]),
		)
		if (text === this.#summaryText) return
		this.#summaryText = text
		this.#changed = true
		this.#summary?.remove()
		this.#summary = this.#element.ownerDocument.createElement('ul')
		this.#summary.dataset.formSummary = ''
		this.#summary.hidden = errors.length === 0
		for (const [index, error] of errors.entries()) {
			const entry = this.#element.ownerDocument.createElement('li')
			const target = targets[index]
			const label = this.#document.field(error.field)?.label ?? error.field
			if (target === undefined) entry.textContent = `${label}: ${error.message}`
			else {
				const link = this.#element.ownerDocument.createElement('a')
				link.href = `#${target.id}`
				link.textContent = `${label}: ${error.message}`
				link.dataset.formField = error.field
				entry.append(link)
			}
			this.#summary.append(entry)
		}
		destination.append(this.#summary)
	}

	#focusable(name: string): HTMLElement | undefined {
		return this.#controls
			.get(name)
			?.filter((control) => !control.matches(':disabled'))
			.map((control) => this.#options?.presentations?.get(control) ?? control)
			?.find(
				(control) =>
					!control.matches(':disabled') &&
					control.closest('[inert]') === null &&
					control.getClientRects().length > 0 &&
					!['hidden', 'collapse'].includes(getComputedStyle(control).visibility) &&
					!(control instanceof HTMLInputElement && control.type === 'hidden'),
			)
	}

	// The browser picks an option by itself while a page moves the options of a list, so the list takes
	// the document's answer.
	#onMutation(records: readonly MutationRecord[]): void {
		for (const { target, removedNodes } of records) {
			const select = target instanceof Element ? target.closest('select') : null
			if (
				select?.type === 'select-one' &&
				Array.from(removedNodes).some((node) => select.contains(node))
			)
				this.#states.delete(select)
		}
		this.#onDocument()
	}

	#onDocument(): void {
		if (this.#destroyed) return
		try {
			this.#drain()
		} catch (error) {
			this.#emitter.emit('error', error)
		}
	}

	#onFill(name: string): void {
		this.#unreadable.delete(name)
		this.#choices.delete(name)
		for (const control of this.#controls.get(name) ?? []) this.#states.delete(control)
		this.#onState()
	}

	#onState(): void {
		this.#notified = false
		this.#onDocument()
	}

	#onDisable(name: string): void {
		if (this.#excluding !== name) this.#logical.add(name)
		this.#onState()
	}

	#onEnable(name: string): void {
		if (this.#excluding !== name) {
			this.#logical.delete(name)
			this.#excluded.delete(name)
		}
		this.#onState()
	}

	#onClear(): void {
		this.#clearPress()
		this.#forget()
		this.#logical.clear()
		this.#excluded.clear()
		this.#unreadable.clear()
		this.#states.clear()
		this.#choices.clear()
		for (const name of this.#document.disabled) this.#logical.add(name)
		this.#onState()
	}

	#onPrepare(): void {
		this.#epoch += 1
		this.#forget()
		this.#onState()
	}

	#onAccept(): void {
		this.#forget()
		this.#onState()
	}

	#onAbort(submission: FormSubmission): void {
		// A page can invalidate a field before or after the abort of the same task.
		if (this.#receipt === submission) queueMicrotask(() => this.#finishRefusal(submission))
		this.#onState()
	}

	#forget(): void {
		this.#receipt = undefined
		this.#anchor = null
	}

	#onInput(event: Event): void {
		const control = event.target
		if (
			!isFormControl(control) ||
			control.form !== this.#element ||
			!this.#document.field(control.name) ||
			this.#destroyed
		)
			return
		try {
			this.#import(control.name)
		} catch (error) {
			this.#emitter.emit('error', error)
		}
	}

	// The browser undoes a prevented click after its listeners, over an answer that one of them wrote.
	#onChoice(event: MouseEvent): void {
		const control = event.target
		if (
			!(control instanceof HTMLInputElement) ||
			!['checkbox', 'radio'].includes(control.type) ||
			control.form !== this.#element
		)
			return
		const name = control.name
		this.#choices.add(name)
		setTimeout(() => {
			if (!this.#choices.delete(name) && event.defaultPrevented) this.#onFill(name)
		}, 0)
	}

	#onClick(event: MouseEvent): void {
		if (this.#pointer !== undefined) this.#click = event
		else if (this.#held()) {
			// A click that reaches the binding after its press settled decides the held touch.
			this.#click = event
			this.#release = setTimeout(() => this.#settlePress(false), 0)
		}
		const control = event.target
		if (control instanceof Element) {
			const link = control.closest('a[data-form-field]')
			if (
				link instanceof HTMLAnchorElement &&
				this.#summary?.contains(link) &&
				link.dataset.formField !== undefined
			) {
				event.preventDefault()
				this.#focusable(link.dataset.formField)?.focus()
			}
		}
		if (
			control instanceof HTMLInputElement &&
			control.form === this.#element &&
			this.#document.field(control.name)?.locked &&
			['file', 'checkbox', 'radio', 'color'].includes(control.type)
		)
			event.preventDefault()
	}

	#onBlur(event: FocusEvent): void {
		this.#releaseHeld()
		const target = event.target
		const control =
			Iterator.from(this.#options?.presentations ?? []).find(
				([, presentation]) => target === presentation,
			)?.[0] ?? target
		if (
			!isFormControl(control) ||
			control.form !== this.#element ||
			!this.#document.field(control.name) ||
			this.#destroyed ||
			this.#document.status !== 'editing'
		)
			return
		if (event.relatedTarget === this.#options?.presentations?.get(control)) return
		if (this.#pointer !== undefined) {
			this.#deferred.add(control.name)
			return
		}
		try {
			this.#document.touch(control.name)
			this.#drain()
		} catch (error) {
			this.#emitter.emit('error', error)
		}
	}

	#onPress(event: PointerEvent): void {
		if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return
		const button = event.target.closest('button,input')
		if (!(
			(button instanceof HTMLButtonElement ||
				(button instanceof HTMLInputElement &&
					['button', 'submit', 'reset', 'image'].includes(button.type))) &&
			button.form === this.#element &&
			!button.matches(':disabled')
		))
			return
		// Touch a previous press still holds joins this press, whose own click decides it.
		if (this.#release !== undefined) clearTimeout(this.#release)
		this.#release = undefined
		this.#click = undefined
		this.#button = button
		this.#pointer = event.pointerId
	}

	#onRelease(event: PointerEvent): void {
		if (event.pointerId !== this.#pointer) return
		// A task keeps the pointerup-to-click sequence free of layout-changing feedback.
		if (this.#release !== undefined) clearTimeout(this.#release)
		const button = this.#button
		// A cancellation or a release away from the pressed button leaves no click to wait for.
		const abandoned =
			event.type === 'pointercancel' ||
			button === undefined ||
			!event.composedPath().includes(button)
		this.#release = setTimeout(() => this.#settlePress(abandoned), 0)
	}

	#settlePress(abandoned: boolean): void {
		const click = this.#click
		this.#pointer = undefined
		this.#release = undefined
		this.#click = undefined
		this.#button = undefined
		// A prevented or stopped click holds the touch until a reset or the next focus change.
		if (abandoned || (click !== undefined && !click.defaultPrevented)) this.#finishPress()
	}

	#held(): boolean {
		return this.#pointer === undefined && this.#release === undefined && this.#deferred.size > 0
	}

	#releaseHeld(): void {
		if (this.#held()) this.#finishPress()
	}

	#finishPress(): void {
		const names = [...this.#deferred]
		this.#clearPress()
		if (this.#destroyed || this.#document.status !== 'editing') return
		try {
			for (const name of names) {
				if (this.#destroyed) break
				this.#document.touch(name)
			}
		} catch (error) {
			this.#emitter.emit('error', error)
		}
	}

	#clearPress(): void {
		if (this.#release !== undefined) clearTimeout(this.#release)
		this.#release = undefined
		this.#pointer = undefined
		this.#click = undefined
		this.#button = undefined
		this.#deferred.clear()
	}

	#onSubmit(event: SubmitEvent): void {
		if (event.defaultPrevented || this.#destroyed) return
		event.preventDefault()
		if (this.#submitting || this.#document.pending !== undefined) {
			this.#emitter.emit(
				'error',
				new FormBindingError('PENDING', 'A submission is already pending'),
			)
			return
		}
		this.#epoch += 1
		this.#submitting = true
		try {
			this.read()
			if (this.#destroyed) return
			for (const field of this.#document.schema.fields) {
				if (!this.#document.disabled.has(field.name)) this.#document.touch(field.name)
				if (this.#destroyed) return
			}
			this.#drain()
			const native = [...this.#controls].filter(
				([name, controls]) =>
					!this.#document.disabled.has(name) &&
					controls.some((control) => control.willValidate && !control.validity.valid),
			)
			if (native.length > 0) {
				this.#focusRefusal(native.map(([name]) => name))
				return
			}
			const result = this.#document.prepare()
			if (this.#destroyed) return
			this.#drain()
			if (result.success) {
				if (!result.value.signal.aborted && this.#document.pending === result.value) {
					this.#receipt = result.value
					this.#anchor = this.#element.ownerDocument.activeElement
					this.#emitter.emit('submit', result.value, event.submitter ?? undefined)
				}
			} else this.#focusRefusal(result.error.map((error) => error.field))
		} catch (error) {
			this.#emitter.emit('error', error)
		} finally {
			this.#submitting = false
		}
	}

	#finishRefusal(submission: FormSubmission): void {
		if (this.#receipt !== submission) return
		const anchor = this.#anchor
		this.#forget()
		const active = this.#element.ownerDocument.activeElement
		if (active !== null && active !== this.#element.ownerDocument.body && active !== anchor) return
		try {
			this.#focusRefusal(
				this.#document.errors
					.filter((error) => error.rule === undefined)
					.map((error) => error.field),
			)
		} catch (error) {
			this.#emitter.emit('error', error)
		}
	}

	#focusRefusal(names: readonly string[]): void {
		const refused = [...new Set(names)]
		// A refused field a person can already reach takes focus before any host reveal runs.
		for (const name of refused) {
			const target = this.#focusable(name)
			if (target !== undefined) {
				target.focus()
				return
			}
		}
		const reveal = this.#options?.reveal
		if (reveal === undefined) return
		const epoch = this.#epoch
		for (const name of refused) {
			if (this.#destroyed || this.#epoch !== epoch) return
			if (this.#focusable(name) === undefined) {
				reveal(name)
				if (this.#destroyed || this.#epoch !== epoch) return
				// The hook may mount, move, or show controls the mutation observer reports only later.
				this.#drain()
			}
			const target = this.#focusable(name)
			if (target !== undefined) {
				target.focus()
				return
			}
		}
	}

	#onReset(event: Event): void {
		if (event.defaultPrevented || this.#destroyed) return
		event.preventDefault()
		try {
			const lists = new Map<HTMLSelectElement, HTMLSelectElement>()
			for (const [control, snapshot] of this.#lists) {
				if (
					control.form === this.#element &&
					control.name === snapshot.name &&
					this.#document.field(control.name)?.control === 'list'
				) {
					lists.set(control, snapshot)
					this.#resets.set(
						control,
						Array.from(control.selectedOptions, (option) => option.value),
					)
				}
			}
			this.#reading = true
			try {
				// Before the clear, so that a `clear` listener can write a control that shows its answers.
				resetFormControls(
					Array.from(this.#element.elements).filter(
						(control) =>
							!('name' in control) ||
							typeof control.name !== 'string' ||
							this.#document.field(control.name) === undefined,
					),
				)
				this.#document.clear()
				for (const [control, snapshot] of lists) {
					if (this.#destroyed) return
					if (control.form !== this.#element || control.name !== snapshot.name) continue
					control.replaceChildren(
						...Array.from(snapshot.childNodes, (node) => node.cloneNode(true)),
					)
					for (const [index, option] of Array.from(control.options).entries()) {
						option.selected = snapshot.options[index]?.selected ?? false
					}
					const field = this.#document.field(control.name)
					if (field !== undefined)
						this.#document.fill(field.name, readFormControls(field, [control]))
				}
			} finally {
				this.#reading = false
			}
			this.refresh()
		} catch (error) {
			this.#emitter.emit('error', error)
		} finally {
			this.#resets.clear()
		}
	}
}
