import { requireValue } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import {
	AUTHORED_FEEDBACK,
	BrowserScenarioHarness,
	buildBrowserStateScenarios,
	collectBrowserMatrixCases,
	collectProjectionCases,
	createBrowserScenarioHarness,
	createMarkupForm,
	createNativeFormFixture,
	driveBrowserMatrixCase,
	drivePresentationCase,
	driveProjectionCase,
	editNativeAnswer,
	readNativeInput,
	readPresentationFeedback,
} from './setupBrowser.js'
import { createProjectionSubject } from './setup.js'

describe('presentation fixtures', () => {
	it('reads authored, cleared, refused, and stale feedback apart', () => {
		const host = document.createElement('div')
		host.innerHTML = '<b></b><i data-form-feedback="port" id="port-feedback"></i>'
		const element = requireValue(host.querySelector('b'))
		const authored = requireValue(AUTHORED_FEEDBACK.get('plain'))
		element.setAttribute('aria-invalid', 'grammar')
		element.setAttribute('aria-describedby', 'hint')
		expect(readPresentationFeedback(host, element, authored)).toBe('authored')
		element.id = 'left-over'
		expect(readPresentationFeedback(host, element, authored)).toBe('stale')
		expect(readPresentationFeedback(host, element, authored, 'port')).toBe('authored')
		element.setAttribute('aria-invalid', 'true')
		element.setAttribute('aria-describedby', 'hint port-feedback')
		expect(readPresentationFeedback(host, element, authored, 'port')).toBe('refused')
		expect(readPresentationFeedback(host, element, authored, 'dock')).toBe('stale')
		element.removeAttribute('aria-invalid')
		expect(readPresentationFeedback(host, element, authored, 'port')).toBe('stale')
		element.setAttribute('aria-describedby', 'hint')
		expect(readPresentationFeedback(host, element, authored, 'port')).toBe('cleared')
		element.setAttribute('aria-describedby', 'other')
		expect(readPresentationFeedback(host, element, authored, 'port')).toBe('stale')
	})

	it('drives one presentation subject and releases its host', () => {
		const before = document.body.childElementCount
		const observed = drivePresentationCase({
			pair: 'unchanged',
			control: 'stays',
			field: 'refused',
			authored: 'plain',
			element: 'external',
			destroy: 'never',
		})
		expect(observed.observed).toStrictEqual({
			first: 'refused',
			second: 'authored',
			native: 'refused',
			link: 'first',
		})
		expect(document.body.childElementCount).toBe(before)
	})
})

describe('native form fixtures', () => {
	it('builds attached native controls, edits them, and releases its resources', () => {
		const fixture = createNativeFormFixture(
			{ fields: [{ name: 'name', control: 'text' }] },
			'<form><input name="name"></form>',
		)
		try {
			expect(fixture.host.isConnected).toBe(true)
			editNativeAnswer(fixture.host, 'name', 'Ada')
			expect(readNativeInput(fixture.host, 'name').value).toBe('Ada')
			expect(() => readNativeInput(fixture.host, 'missing')).toThrow('Missing input')
			expect(() => editNativeAnswer(fixture.host, 'missing', '')).toThrow('Missing control')
		} finally {
			fixture.destroy()
		}
		expect(fixture.host.isConnected).toBe(false)
		expect(fixture.binding.destroyed).toBe(true)
	})

	it('refuses missing forms and cleans failed construction', () => {
		expect(() =>
			createNativeFormFixture({ fields: [{ name: 'name', control: 'text' }] }, '<span></span>'),
		).toThrow('requires a form')
		expect(() =>
			createNativeFormFixture(
				{ fields: [{ name: 'name', control: 'text' }] },
				'<form><input name="name"><input name="name"></form>',
			),
		).toThrow('Incompatible controls')
	})

	it('drives BrowserScenarioHarness, single/collected matrix cases, and browser scenarios', async () => {
		const harness = createBrowserScenarioHarness({ defer: true })
		try {
			expect(harness).toBeInstanceOf(BrowserScenarioHarness)
			await harness.arrange('bound', true)
			expect(harness.state).toBe('bound')
			expect(await harness.act('submit')).toBe('submitted')
			expect(harness.state).toBe('busy')
		} finally {
			harness.destroy()
		}

		const observed = await driveBrowserMatrixCase({
			surface: 'browser',
			from: 'bound',
			event: 'submit',
			valid: 'yes',
			defer: 'no',
		})
		expect(observed.observed).toStrictEqual({ to: 'busy', outcome: 'submitted' })

		const collected = await collectBrowserMatrixCases([
			{ surface: 'browser', from: 'bound', event: 'reset', valid: 'no', defer: 'no' },
		])
		expect(collected).toHaveLength(1)
		expect(collected[0]?.observed).toStrictEqual({ to: 'bound', outcome: 'reset' })
		expect(buildBrowserStateScenarios().length).toBeGreaterThan(0)
	})

	it('mounts markup forms and drives projection subjects cleanly', async () => {
		const markup = createMarkupForm('<form><input name="title" value="Notes"></form>')
		try {
			expect(markup.host.isConnected).toBe(true)
			expect(markup.element.elements).toHaveLength(1)
		} finally {
			markup.destroy()
		}
		expect(markup.host.isConnected).toBe(false)
		expect(() => createMarkupForm('<div></div>')).toThrow('requires a form')

		const observed = await driveProjectionCase(createProjectionSubject({ control: 'email' }))
		expect(observed.observed).toStrictEqual({
			result: 'field',
			field: 'text',
			required: 'no',
			answer: 'default',
			bound: 'active',
		})
		const collected = await collectProjectionCases([createProjectionSubject({ control: 'month' })])
		expect(collected).toHaveLength(1)
		expect(collected[0]?.observed.result).toBe('refused')
	})
})
