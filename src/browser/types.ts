import type { EmitterErrorHandler, EmitterHooks, EmitterInterface } from '@orkestrel/emitter'
import type { FormInterface, FormSchema, FormSubmission, FormValues } from '@src/core'

/** Represents a native answer control admitted by the binding. */
export type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

/** Names a native binding refusal. */
export type FormBindingErrorCode = 'CONTROL' | 'PENDING' | 'DOM'

/** Lists the native binding's notifications after their associated DOM effects. */
export type FormBindingEventMap = {
	readonly render: readonly []
	/** Reports a control after its native value changes during document projection. */
	readonly write: readonly [control: FormControl]
	readonly submit: readonly [submission: FormSubmission, submitter: HTMLElement | undefined]
	readonly error: readonly [error: unknown]
}

/** Configures neutral feedback destinations and isolated event listeners. */
export interface FormBindingOptions {
	readonly feedback?: ReadonlyMap<string, HTMLElement>
	readonly summary?: HTMLElement
	/**
	 * Maps native controls to feedback and summary focus targets whose departure touches the field.
	 * The binding reads the map at each use, so a pair set or removed after construction takes effect
	 * at the next projection, which restores the authored attributes of an element whose pair ended.
	 * A change to the map alone starts no projection; call `refresh` to run one.
	 */
	readonly presentations?: ReadonlyMap<FormControl, HTMLElement>
	/**
	 * Defers blur touch until a same-form button's primary pointer press finishes. A release on the
	 * button whose click was prevented or stopped keeps the touch pending until a reset or the next
	 * focus change. Default: false.
	 */
	readonly defer?: boolean
	/**
	 * Brings a refused field into the document before the binding focuses it, both after a submission
	 * that fails its checks and after an abort that leaves a failure from outside. The binding calls it
	 * synchronously with each refused field's name in order when no refused field has a focusable
	 * control, and rediscovers controls after each call.
	 */
	readonly reveal?: (name: string) => void
	readonly on?: EmitterHooks<FormBindingEventMap>
	readonly error?: EmitterErrorHandler
}

/** Declares a native form's borrowed document and synchronization lifecycle. */
export interface FormBindingInterface {
	readonly element: HTMLFormElement
	readonly document: FormInterface
	readonly destroyed: boolean
	readonly emitter: EmitterInterface<FormBindingEventMap>
	/** Imports mounted enabled controls without acknowledging their answers. */
	read(): void
	/** Rediscovers controls and projects the document into the native form. */
	refresh(): void
	/** Releases owned DOM effects and listeners without destroying the document. */
	destroy(): void
}

/** Records an attribute's authored value and the binding's last contribution. */
export interface FormBindingAttribute {
	readonly original: string | null
	readonly value: string | null
}

/** Records the binding's custom-validity contribution beside the authored message. */
export interface FormBindingValidity {
	readonly original: string
	readonly value: string
}

/** Holds the schema and the answers that a native form's markup declares. */
export interface FormProjection {
	readonly schema: FormSchema
	readonly values: FormValues
}
