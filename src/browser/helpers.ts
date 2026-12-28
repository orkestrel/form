import type {
	CheckboxField,
	ColorField,
	ConfirmField,
	DateField,
	DatetimeField,
	EditorField,
	FieldChoice,
	FieldError,
	FieldRuleName,
	FieldValue,
	FileField,
	FormField,
	FormSchema,
	ListField,
	NumberField,
	PasswordField,
	SelectField,
	TextField,
	TimeField,
} from '@src/core'
import type { FormControl, FormProjection } from './types.js'
import { attempt, isFiniteNumber } from '@orkestrel/contract'
import { auditSchema, defineEntry, formatMessage, matchesAnswer, matchesField } from '@src/core'
import { FormBindingError } from './errors.js'
import { isFormControl } from './validators.js'

/**
 * Checks a native control population against a field's declared value shape.
 * @param field - The declared field.
 * @param controls - Associated controls sharing its name.
 * @returns True if the population has an unambiguous compatible shape; false otherwise.
 * @example
 * ```ts
 * matchesFormControls({ control: 'text', name: 'name' }, [document.createElement('input')]) // true
 * ```
 */
export function matchesFormControls(field: FormField, controls: readonly FormControl[]): boolean {
	if (controls.length === 0) return true
	if (controls.length > 1 && field.control !== 'checkbox' && field.control !== 'select')
		return false
	return controls.every((control) => {
		if (control instanceof HTMLTextAreaElement)
			return field.control === 'editor' && controls.length === 1
		if (control instanceof HTMLSelectElement) {
			return (
				controls.length === 1 &&
				(control.multiple
					? field.control === 'checkbox' || field.control === 'list'
					: field.control === 'select')
			)
		}
		switch (field.control) {
			case 'text':
				return ['text', 'search', 'email', 'url', 'tel', 'hidden'].includes(control.type)
			case 'password':
				return control.type === 'password' || control.type === 'text'
			case 'number':
				return control.type === 'number' || control.type === 'range'
			case 'datetime':
				return control.type === 'datetime-local'
			case 'confirm':
				return control.type === 'checkbox'
			case 'checkbox':
				return (
					control.type === 'checkbox' &&
					controls.every((entry) => entry instanceof HTMLInputElement)
				)
			case 'select':
				return (
					control.type === 'radio' &&
					controls.every((entry) => entry instanceof HTMLInputElement && entry.type === 'radio')
				)
			case 'editor':
				return false
			default:
				return control.type === field.control
		}
	})
}

/**
 * Checks whether a numeric control's own text already parses to the document's number.
 * @param control - The native control to inspect.
 * @param value - The document's answer for the control's field.
 * @returns True if a number or range input holds nonblank text whose parsed number equals the answer; false otherwise.
 * @remarks
 * The binding keeps such text instead of rewriting it, so a typed `1.50` survives projection of
 * `1.5`. The input's value is the platform's locale-independent number text, and the comparison
 * uses the document's own equality, so `-0` text matches a `0` answer. Blank text, which bad
 * input also reports, never matches.
 * @example
 * ```ts
 * const input = document.createElement('input')
 * input.type = 'number'
 * input.value = '1.50'
 * matchesNativeNumber(input, 1.5) // true
 * ```
 */
export function matchesNativeNumber(control: FormControl, value: FieldValue | undefined): boolean {
	return (
		control instanceof HTMLInputElement &&
		(control.type === 'number' || control.type === 'range') &&
		isFiniteNumber(value) &&
		control.value !== '' &&
		control.valueAsNumber === value
	)
}

/**
 * Reads native constraint messages not already reported by document rules.
 * @param control - The native control with binding-owned custom validity removed.
 * @param errors - The document's reported failures.
 * @param message - The field's own message, returned one time for a failed native constraint or
 *   bad input where no named rule of the field is reported. Authored custom validity keeps its
 *   exact text.
 * @returns Uncovered constraint messages, preserving authored custom validity.
 * @remarks
 * A lone native failure retains platform copy. Competing failures use constraint-specific
 * copy because the platform exposes only one message for the whole control.
 * @example
 * ```ts
 * const input = document.createElement('input')
 * input.name = 'name'
 * input.required = true
 * readNativeMessages(input, [{ field: 'name', rule: 'required', message: 'Enter a name' }]) // []
 * ```
 */
export function readNativeMessages(
	control: FormControl,
	errors: readonly FieldError[],
	message?: string,
): readonly string[] {
	const fieldErrors = errors.filter((error) => error.field === control.name)
	const rules = new Set(fieldErrors.map((error) => error.rule))
	const validity = control.validity
	const failures = new Map<FieldRuleName, string>()
	if (validity.valueMissing) failures.set('required', formatMessage('required'))
	if (validity.rangeUnderflow)
		failures.set('minimum', formatMessage('minimum', control.getAttribute('min') ?? ''))
	if (validity.rangeOverflow)
		failures.set('maximum', formatMessage('maximum', control.getAttribute('max') ?? ''))
	if (validity.tooShort)
		failures.set('minimum', formatMessage('minimum', control.getAttribute('minlength') ?? ''))
	if (validity.tooLong)
		failures.set('maximum', formatMessage('maximum', control.getAttribute('maxlength') ?? ''))
	if (validity.stepMismatch) failures.set('step', 'Use a permitted value for this step')
	if (validity.patternMismatch) failures.set('pattern', formatMessage('pattern'))
	if (validity.typeMismatch && control instanceof HTMLInputElement) {
		if (control.type === 'email') failures.set('email', formatMessage('email'))
		else if (control.type === 'url') failures.set('url', formatMessage('url'))
	}
	const messages: string[] = []
	if (validity.customError) messages.push(control.validationMessage)
	const own = message === '' ? undefined : message
	if (own !== undefined) {
		const named = fieldErrors.some((error) => error.rule !== undefined)
		if (!named && (validity.badInput || failures.size > 0)) {
			messages.push(own)
		}
		return messages
	}
	const lone = failures.size + Number(validity.customError) + Number(validity.badInput) === 1
	if (validity.badInput) messages.push(lone ? control.validationMessage : 'Enter a valid value')
	for (const [rule, text] of failures) {
		if (!rules.has(rule)) messages.push(lone ? control.validationMessage : text)
	}
	return messages
}

/**
 * Reads one compatible native population using the document's blank-to-absence semantics.
 * @param field - The field declaring the answer shape.
 * @param controls - Controls sharing the field's name, in native order.
 * @returns The native answer, or undefined for an absent answer or empty population.
 * @throws Thrown when the population or answer is incompatible, including numeric bad input.
 * @example
 * ```ts
 * const input = document.createElement('input')
 * input.value = 'Ada'
 * readFormControls({ control: 'text', name: 'name' }, [input]) // 'Ada'
 * ```
 */
export function readFormControls(
	field: FormField,
	controls: readonly FormControl[],
): FieldValue | undefined {
	if (!matchesFormControls(field, controls)) {
		throw new FormBindingError('CONTROL', `Incompatible controls for "${field.name}"`, {
			field: field.name,
		})
	}
	const first = controls[0]
	if (first === undefined) return undefined
	const read = attempt(() => {
		if (field.control === 'list' && first instanceof HTMLSelectElement) {
			return Array.from(first.selectedOptions)
				.filter((option) => !option.matches(':disabled'))
				.map((option) => option.value)
		} else if (field.control === 'checkbox') {
			return first instanceof HTMLSelectElement
				? Array.from(first.selectedOptions, (option) => option.value)
				: controls
						.filter((control) => control instanceof HTMLInputElement && control.checked)
						.map((control) => control.value)
		} else if (field.control === 'select' && first instanceof HTMLInputElement) {
			return controls.find((control) => control instanceof HTMLInputElement && control.checked)
				?.value
		} else if (field.control === 'confirm' && first instanceof HTMLInputElement) {
			return first.checked
		} else if (field.control === 'number' && first instanceof HTMLInputElement) {
			if (first.validity.badInput)
				throw new FormBindingError('CONTROL', 'Enter a number', { field: field.name })
			return first.value === '' ? undefined : first.valueAsNumber
		} else if (field.control === 'file' && first instanceof HTMLInputElement) {
			return Array.from(first.files ?? [], (file) => file.name)
		} else {
			return first.value
		}
	})
	if (!read.success) throw read.error
	const value = read.value
	if (!matchesAnswer(value)) return undefined
	if (value !== undefined && !matchesField(field, value)) {
		throw new FormBindingError('CONTROL', `Incompatible native answer for "${field.name}"`, {
			field: field.name,
		})
	}
	return value
}

/**
 * Returns native controls to the defaults their markup declares, as a native form reset does.
 * @param controls - The controls to reset, in native order; other elements stay as they are.
 * @remarks Dispatches no event.
 * @example
 * ```ts
 * const input = document.createElement('input')
 * input.defaultValue = 'Ada'
 * input.value = 'Grace'
 * resetFormControls([input])
 * input.value // 'Ada'
 * ```
 */
export function resetFormControls(controls: readonly Element[]): void {
	for (const control of controls) {
		if (control instanceof HTMLInputElement) {
			if (control.type === 'file') control.value = ''
			else if (control.type === 'checkbox' || control.type === 'radio')
				control.checked = control.defaultChecked
			else control.value = control.defaultValue
		} else if (control instanceof HTMLSelectElement) {
			for (const option of Array.from(control.options)) option.selected = option.defaultSelected
		} else if (control instanceof HTMLTextAreaElement || control instanceof HTMLOutputElement) {
			control.value = control.defaultValue
		}
	}
}

/**
 * Reads the person-visible label text of an element without nested answer controls.
 * @param element - The label, legend, or `aria-labelledby` target to inspect.
 * @returns The whitespace-normalized text, or undefined when blank.
 * @example
 * ```ts
 * const label = document.createElement('label')
 * label.innerHTML = 'Country <select name="country"><option value="lv">Latvia</option></select>'
 * readLabelText(label) // 'Country'
 * ```
 */
export function readLabelText(element: Element): string | undefined {
	const clone = element.cloneNode(true)
	if (!(clone instanceof Element)) return undefined
	for (const nested of Array.from(clone.querySelectorAll('input,select,textarea'))) nested.remove()
	const text = clone.textContent.replace(/\s+/g, ' ').trim()
	return text === '' ? undefined : text
}

/**
 * Reads the person-visible label text of one native control.
 * @param control - The native control whose label to inspect.
 * @returns The normalized label text from the first label element, `aria-labelledby`, or `aria-label`, or undefined when absent.
 * @remarks
 * Strips nested answer controls from cloned label elements so wrapping labels never include
 * option text or textarea defaults.
 * @example
 * ```ts
 * const label = document.createElement('label')
 * label.innerHTML = 'Country <select name="country"><option value="lv">Latvia</option></select>'
 * const select = label.querySelector('select')
 * if (select !== null) readControlLabel(select) // 'Country'
 * ```
 */
export function readControlLabel(control: FormControl): string | undefined {
	const firstLabel = control.labels?.[0]
	if (firstLabel !== undefined) {
		const text = readLabelText(firstLabel)
		if (text !== undefined) return text
	}
	const labelledBy = control.getAttribute('aria-labelledby')
	if (labelledBy !== null) {
		const root = control.getRootNode()
		const parts = labelledBy
			.split(/\s+/)
			.filter((id) => id !== '')
			.map((id) => {
				const lookup = attempt(() =>
					root instanceof Document || root instanceof ShadowRoot
						? root.getElementById(id)
						: root instanceof Element || root instanceof DocumentFragment
							? root.querySelector(`#${CSS.escape(id)}`)
							: null,
				)
				const target = lookup.success ? lookup.value : null
				return target === null ? undefined : readLabelText(target)
			})
			.filter((part): part is string => part !== undefined)
		if (parts.length > 0) return parts.join(' ')
	}
	const ariaLabel = control.getAttribute('aria-label')?.replace(/\s+/g, ' ').trim()
	return ariaLabel !== undefined && ariaLabel !== '' ? ariaLabel : undefined
}

/**
 * Reads the first legend of the nearest fieldset that contains every control in a group.
 * @param controls - The native controls that share a field name.
 * @returns The normalized legend text, or undefined when no shared fieldset carries a nonblank legend.
 * @example
 * ```ts
 * const fieldset = document.createElement('fieldset')
 * fieldset.innerHTML = '<legend>Topics</legend><input type="checkbox" name="t" value="a">'
 * readFieldsetLabel(Array.from(fieldset.querySelectorAll('input'))) // 'Topics'
 * ```
 */
export function readFieldsetLabel(controls: readonly FormControl[]): string | undefined {
	const first = controls[0]
	if (first === undefined) return undefined
	const ancestors = first.ownerDocument.createTreeWalker(
		first.getRootNode(),
		NodeFilter.SHOW_ELEMENT,
	)
	ancestors.currentNode = first
	while (true) {
		const ancestor = ancestors.parentNode()
		if (ancestor === null) return undefined
		if (
			ancestor instanceof HTMLFieldSetElement &&
			controls.every((entry) => ancestor.contains(entry))
		) {
			const legend = Array.from(ancestor.children).find(
				(child) => child instanceof HTMLLegendElement,
			)
			return legend === undefined ? undefined : readLabelText(legend)
		}
	}
}

/**
 * Collects named native answer controls from a form in `element.elements` order.
 * @param element - The native form to scan.
 * @returns A readonly map from field name to its associated answer controls.
 * @throws Thrown when a nameless control declares a native constraint or when the form declares no named answer controls.
 * @example
 * ```ts
 * const form = document.createElement('form')
 * form.innerHTML = '<input name="email">'
 * collectFormControls(form).has('email') // true
 * ```
 */
export function collectFormControls(
	element: HTMLFormElement,
): ReadonlyMap<string, readonly FormControl[]> {
	const groups = new Map<string, FormControl[]>()
	for (const control of Array.from(element.elements)) {
		if (!isFormControl(control) || control.form !== element) continue
		if (
			control instanceof HTMLInputElement &&
			['submit', 'reset', 'button', 'image'].includes(control.type)
		)
			continue
		if (control.name === '') {
			const attribute = [
				'required',
				'pattern',
				'min',
				'max',
				'step',
				'minlength',
				'maxlength',
			].find((name) => control.hasAttribute(name))
			if (attribute !== undefined) {
				const tag = control.id !== '' ? `#${control.id}` : control.tagName.toLowerCase()
				throw new FormBindingError(
					'CONTROL',
					`Unnamed ${tag} control declares "${attribute}"; add a name attribute or remove the constraint.`,
					{ attribute },
				)
			}
			continue
		}
		const group = groups.get(control.name) ?? []
		group.push(control)
		groups.set(control.name, group)
	}
	if (groups.size === 0) {
		throw new FormBindingError(
			'CONTROL',
			'Form declares no named controls; add a named control before reading it.',
		)
	}
	return new Map([...groups].map(([name, group]) => [name, Object.freeze(group)]))
}

/**
 * Reads one native input element into its schema field declaration.
 * @param name - The field name.
 * @param control - The native input element.
 * @returns A frozen field declaration carrying no default and `required` where mapped.
 * @throws Thrown when the input uses an unsupported type such as `month` or `week`.
 * @example
 * ```ts
 * const input = document.createElement('input')
 * input.type = 'email'
 * input.name = 'email'
 * input.required = true
 * readFormInput('email', input) // { control: 'text', name: 'email', rule: { required: true } }
 * ```
 */
export function readFormInput(name: string, control: HTMLInputElement): FormField {
	const unsupported = [control.type, control.getAttribute('type')?.trim().toLowerCase()].find(
		(entry) => entry === 'month' || entry === 'week',
	)
	if (unsupported !== undefined) {
		throw new FormBindingError(
			'CONTROL',
			`Input "${name}" uses unsupported type "${unsupported}"; replace it with a date or text input.`,
			{ field: name },
		)
	}
	const label = readControlLabel(control)
	const base = { name, ...(label === undefined ? {} : { label }) }
	const required = control.required ? Object.freeze({ required: true }) : undefined
	const tokens = (control.getAttribute('autocomplete') ?? '').trim().toLowerCase().split(/\s+/)
	const inputType =
		control.type === 'text' &&
		(tokens.includes('current-password') || tokens.includes('new-password'))
			? 'password'
			: control.type
	switch (inputType) {
		case 'text':
		case 'search':
		case 'email':
		case 'url':
		case 'tel':
		case 'hidden':
		case 'number':
		case 'range': {
			const numeric = inputType === 'number' || inputType === 'range'
			const hidden = inputType === 'hidden'
			const placeholder =
				!hidden && inputType !== 'range' && control.placeholder !== ''
					? control.placeholder
					: undefined
			return Object.freeze<TextField | NumberField>({
				control: numeric ? 'number' : 'text',
				...base,
				...(hidden ? { hidden: true } : {}),
				...(placeholder === undefined ? {} : { placeholder }),
				...(!hidden && required !== undefined ? { rule: required } : {}),
			})
		}
		case 'password':
		case 'date':
		case 'time':
		case 'datetime-local':
		case 'color':
		case 'checkbox': {
			const mapped =
				inputType === 'datetime-local'
					? 'datetime'
					: inputType === 'checkbox'
						? 'confirm'
						: inputType
			const rule = inputType === 'color' || inputType === 'checkbox' ? undefined : required
			return Object.freeze<
				PasswordField | DateField | TimeField | DatetimeField | ColorField | ConfirmField
			>({
				control: mapped,
				...base,
				...(rule === undefined ? {} : { rule }),
			})
		}
		case 'file': {
			const accept = control.accept
				.split(',')
				.map((entry) => entry.trim())
				.filter((entry) => entry !== '')
			return Object.freeze<FileField>({
				control: 'file',
				...base,
				...(accept.length > 0 ? { accept: Object.freeze(accept) } : {}),
				...(control.multiple ? { multiple: true } : {}),
			})
		}
		default:
			throw new FormBindingError(
				'CONTROL',
				`Input "${name}" uses unsupported type "${control.type}"; replace it with a supported control.`,
				{ field: name },
			)
	}
}

/**
 * Reads one named native control population into its schema field declaration.
 * @param name - The field name shared by the controls.
 * @param controls - Associated controls sharing that name, in native order.
 * @returns A frozen field declaration matching the native population, with no default.
 * @throws Thrown when the population is empty, duplicates a scalar control, mixes control kinds, or uses an unsupported input type.
 * @example
 * ```ts
 * const textarea = document.createElement('textarea')
 * textarea.name = 'bio'
 * textarea.required = true
 * readFormField('bio', [textarea]) // { control: 'editor', name: 'bio', rule: { required: true } }
 * ```
 */
export function readFormField(name: string, controls: readonly FormControl[]): FormField {
	if (controls.length === 0) {
		throw new FormBindingError(
			'CONTROL',
			`Field "${name}" has no controls; provide at least one control.`,
			{ field: name },
		)
	}
	const radios = controls.filter(
		(entry): entry is HTMLInputElement =>
			entry instanceof HTMLInputElement && entry.type === 'radio',
	)
	if (radios.length === controls.length) {
		const label = readFieldsetLabel(radios)
		const choices = Object.freeze(
			radios.map((radio) =>
				Object.freeze<FieldChoice>({
					value: radio.value,
					label: readControlLabel(radio) ?? radio.value,
				}),
			),
		)
		const required = radios.some((radio) => radio.required)
			? Object.freeze({ required: true })
			: undefined
		return Object.freeze<SelectField>({
			control: 'select',
			name,
			...(label === undefined ? {} : { label }),
			choices,
			...(required === undefined ? {} : { rule: required }),
		})
	}
	if (controls.length > 1) {
		const boxes = controls.filter(
			(entry): entry is HTMLInputElement =>
				entry instanceof HTMLInputElement && entry.type === 'checkbox',
		)
		if (boxes.length === controls.length) {
			const label = readFieldsetLabel(boxes)
			const choices = Object.freeze(
				boxes.map((box) =>
					Object.freeze<FieldChoice>({
						value: box.value,
						label: readControlLabel(box) ?? box.value,
					}),
				),
			)
			return Object.freeze<CheckboxField>({
				control: 'checkbox',
				name,
				...(label === undefined ? {} : { label }),
				choices,
			})
		}
		throw new FormBindingError(
			'CONTROL',
			`Field "${name}" mixes incompatible controls or repeats a scalar control; give each control its own name.`,
			{ field: name },
		)
	}
	const [control] = controls
	if (control instanceof HTMLTextAreaElement) {
		const label = readControlLabel(control)
		const placeholder = control.placeholder !== '' ? control.placeholder : undefined
		const required = control.required ? Object.freeze({ required: true }) : undefined
		return Object.freeze<EditorField>({
			control: 'editor',
			name,
			...(label === undefined ? {} : { label }),
			...(placeholder === undefined ? {} : { placeholder }),
			...(required === undefined ? {} : { rule: required }),
		})
	}
	if (control instanceof HTMLSelectElement) {
		const label = readControlLabel(control)
		const required = control.required ? Object.freeze({ required: true }) : undefined
		if (control.multiple) {
			return Object.freeze<ListField>({
				control: 'list',
				name,
				...(label === undefined ? {} : { label }),
				...(required === undefined ? {} : { rule: required }),
			})
		}
		const choices = Object.freeze(
			Array.from(control.options)
				.filter((option) => matchesAnswer(option.value))
				.map((option) =>
					Object.freeze<FieldChoice>({
						value: option.value,
						label: option.label.trim() || option.text.trim() || option.value,
					}),
				),
		)
		return Object.freeze<SelectField>({
			control: 'select',
			name,
			...(label === undefined ? {} : { label }),
			choices,
			open: true,
			...(required === undefined ? {} : { rule: required }),
		})
	}
	if (control instanceof HTMLInputElement) return readFormInput(name, control)
	throw new FormBindingError(
		'CONTROL',
		`Field "${name}" uses an unsupported control; replace it with an input, select, or textarea.`,
		{ field: name },
	)
}

/**
 * Reads a native form's markup and live answers into a sound schema and value projection.
 * @param element - The native form to project, including externally associated controls.
 * @returns A frozen projection carrying the audited schema with no defaults and the current answers.
 * @throws Thrown when any control or population is refused, or when the projected schema or an answer fails validation.
 * @remarks
 * Writes nothing to the page. Repeats only `required` where mapped, leaving other native
 * constraints on their controls. The schema carries no `default`; `values` holds what each
 * control holds at the read, and a control holding bad input contributes no value and throws no refusal.
 * @example
 * ```ts
 * const form = document.createElement('form')
 * form.innerHTML = '<label>Email<input type="email" name="email" value="ada@example.test" required></label>'
 * const { schema, values } = readForm(form)
 * schema.fields[0]?.control // 'text'
 * values.email // 'ada@example.test'
 * ```
 */
export function readForm(element: HTMLFormElement): FormProjection {
	const groups = collectFormControls(element)
	const fields = Object.freeze([...groups].map(([name, controls]) => readFormField(name, controls)))
	const schema: FormSchema = Object.freeze({ fields })
	const faults = auditSchema(schema)
	if (faults.length > 0) {
		throw new FormBindingError('CONTROL', `${faults[0]}; fix the form markup before reading it.`, {
			problems: [...faults],
		})
	}
	const values: Record<string, FieldValue> = {}
	for (const field of fields) {
		const controls = groups.get(field.name) ?? []
		if (controls.some((control) => control.validity.badInput)) continue
		const value = readFormControls(field, controls)
		if (value !== undefined) defineEntry(values, field.name, value)
	}
	return Object.freeze({ schema, values: Object.freeze(values) })
}
