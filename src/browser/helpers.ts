import type { FieldError, FieldRuleName, FieldValue, FormField } from '@src/core'
import type { FormControl } from './types.js'
import { attempt, isFiniteNumber } from '@orkestrel/contract'
import { formatMessage, matchesAnswer, matchesField } from '@src/core'
import { FormBindingError } from './errors.js'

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
): readonly string[] {
	const rules = new Set(
		errors.filter((error) => error.field === control.name).map((error) => error.rule),
	)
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
	const lone = failures.size + Number(validity.customError) + Number(validity.badInput) === 1
	if (validity.badInput) messages.push(lone ? control.validationMessage : 'Enter a valid value')
	for (const [rule, message] of failures) {
		if (!rules.has(rule)) messages.push(lone ? control.validationMessage : message)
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
