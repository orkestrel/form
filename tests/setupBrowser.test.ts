import { describe, expect, it } from 'vitest'
import {
	BrowserScenarioHarness,
	buildBrowserStateScenarios,
	collectBrowserMatrixCases,
	createBrowserScenarioHarness,
	createNativeFormFixture,
	driveBrowserMatrixCase,
	editNativeAnswer,
	readNativeInput,
} from './setupBrowser.js'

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
})
