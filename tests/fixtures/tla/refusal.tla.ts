// Traces: src/browser/FormBinding.ts:223-270
// Traces: src/browser/FormBinding.ts:868-898
// Traces: src/browser/FormBinding.ts:1045-1136
interface RefusalState {
	destroyed: boolean
	receipt: 'none' | 'held' | 'external'
	focus: 'anchor' | 'body' | 'moved' | 'refused'
	error: 'none' | 'named' | 'ruleless'
	cleared: boolean
	refusalQueued: boolean
	focusAtMove: 'unset' | 'anchor' | 'body' | 'moved' | 'refused'
	errorAtMove: 'unset' | 'none' | 'named' | 'ruleless'
	destroyedAtMove: boolean
	receiptAtMove: 'none' | 'held' | 'external'
	clearedAtMove: boolean
}

const state: RefusalState = {
	destroyed: false,
	receipt: 'none',
	focus: 'anchor',
	error: 'none',
	cleared: false,
	refusalQueued: false,
	focusAtMove: 'unset',
	errorAtMove: 'unset',
	destroyedAtMove: false,
	receiptAtMove: 'none',
	clearedAtMove: false,
}

export function submit(): void {
	if (state.destroyed || state.receipt !== 'none') return
	state.receipt = 'held'
	state.focus = 'anchor'
	state.refusalQueued = false
}

export function prepareExternal(): void {
	if (state.destroyed || state.receipt !== 'none') return
	state.receipt = 'external'
	state.refusalQueued = false
}

export function blurToBody(): void {
	if (state.focus !== 'anchor') return
	state.focus = 'body'
}

export function moveFocus(): void {
	if (state.focus === 'moved') return
	state.focus = 'moved'
}

export function failRule(): void {
	if (state.destroyed || state.error === 'named') return
	state.error = 'named'
}

export function invalidate(): void {
	if (state.destroyed || state.error === 'ruleless') return
	state.error = 'ruleless'
}

export function accept(): void {
	if (state.destroyed || state.receipt === 'none') return
	state.receipt = 'none'
}

export function abort(): void {
	if (state.destroyed || state.receipt === 'none') return
	if (state.receipt === 'held') {
		state.refusalQueued = true
		state.cleared = false
	}
	state.receipt = 'none'
}

export function clear(): void {
	if (state.destroyed) return
	state.receipt = 'none'
	state.error = 'none'
	state.cleared = true
	state.refusalQueued = false
}

export function destroy(): void {
	if (state.destroyed) return
	state.destroyed = true
	state.receipt = 'none'
	state.refusalQueued = false
}

export function finishRefusal(): void {
	if (!state.refusalQueued) return
	state.refusalQueued = false
	if (state.focus === 'moved') return
	if (state.error !== 'ruleless') return
	state.focusAtMove = state.focus
	state.errorAtMove = state.error
	state.destroyedAtMove = state.destroyed
	state.receiptAtMove = state.receipt
	state.clearedAtMove = state.cleared
	state.focus = 'refused'
}

export function neverTakesMovedFocus(): boolean {
	return state.focusAtMove !== 'moved'
}

export function noFocusAfterDestroy(): boolean {
	return !state.destroyedAtMove
}

export function noFocusDuringLaterPreparation(): boolean {
	return state.receiptAtMove === 'none'
}

export function noFocusWithoutRulelessError(): boolean {
	return state.errorAtMove === 'unset' || state.errorAtMove === 'ruleless'
}

export function noFocusAfterClear(): boolean {
	return !state.clearedAtMove
}
