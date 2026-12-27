// Traces: src/browser/FormBinding.ts:212-291
// Traces: src/browser/FormBinding.ts:878-1005
interface FormBindingPressState {
	destroyed: boolean
	pointerHeld: boolean
	releaseTimer: boolean
	deferredTouch: boolean
	flushingTouch: boolean
	microtaskQueued: boolean
	lastTouch: 'none' | 'live' | 'afterDestroy'
	lastDrain: 'none' | 'live' | 'afterDestroy'
}

const state: FormBindingPressState = {
	destroyed: false,
	pointerHeld: false,
	releaseTimer: false,
	deferredTouch: false,
	flushingTouch: false,
	microtaskQueued: false,
	lastTouch: 'none',
	lastDrain: 'none',
}

export function pressDown(): void {
	if (state.destroyed) return
	if (state.releaseTimer) state.releaseTimer = false
	state.pointerHeld = true
}

export function blurField(): void {
	if (state.destroyed) return
	if (state.pointerHeld) state.deferredTouch = true
}

export function releasePointer(): void {
	if (state.destroyed || !state.pointerHeld) return
	state.releaseTimer = true
}

export function settlePress(): void {
	if (!state.releaseTimer) return
	state.releaseTimer = false
	state.pointerHeld = false
	if (state.deferredTouch) {
		state.deferredTouch = false
		if (!state.destroyed) state.flushingTouch = true
	}
}

export function queueDrain(): void {
	if (state.destroyed || state.microtaskQueued) return
	state.microtaskQueued = true
}

export function runDrain(): void {
	if (!state.microtaskQueued) return
	state.microtaskQueued = false
	if (state.destroyed) return
	state.lastDrain = state.destroyed ? 'afterDestroy' : 'live'
}

export function releaseHeld(): void {
	if (!state.deferredTouch || state.pointerHeld || state.releaseTimer) return
	state.deferredTouch = false
	if (state.destroyed) return
	state.flushingTouch = true
}

export function emitTouch(): void {
	if (!state.flushingTouch) return
	state.flushingTouch = false
	if (state.destroyed) return
	state.lastTouch = state.destroyed ? 'afterDestroy' : 'live'
}

export function destroy(): void {
	if (state.destroyed) return
	state.destroyed = true
	state.releaseTimer = false
	state.pointerHeld = false
	state.deferredTouch = false
}

export function noTouchAfterDestroy(): boolean {
	return state.lastTouch !== 'afterDestroy'
}

export function noTimerLeakAfterDestroy(): boolean {
	return !state.destroyed || !state.releaseTimer
}

export function noMicrotaskDrainAfterDestroy(): boolean {
	return state.lastDrain !== 'afterDestroy'
}

export function deferredClearedAtDestroy(): boolean {
	return !state.destroyed || !state.deferredTouch
}
