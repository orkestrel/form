import { createFormBinding } from '@src/browser'
import { createForm } from '@src/core'
import {
	createTeardown,
	executeScenarios,
	filterMatrixDistinct,
	parseMatrix,
	requireValue,
	scanMatrixCases,
} from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import formMatrixMarkdown from '../../fixtures/matrices/form.md?raw'
import presentationMatrixMarkdown from '../../fixtures/matrices/presentation.md?raw'
import { BROWSER_MATRIX_SUBJECTS, PRESENTATION_SUBJECTS } from '../../setup.js'
import {
	buildBrowserStateScenarios,
	collectBrowserMatrixCases,
	createBrowserScenarioHarness,
	drivePresentationCase,
} from '../../setupBrowser.js'

describe('browser integration', () => {
	it('executes the native guide example with the documented values', () => {
		const element = document.createElement('form')
		element.innerHTML = '<input name="name"><button>Save</button>'
		document.body.append(element)
		const model = createForm({ fields: [{ name: 'name', control: 'text', default: 'Ada' }] })
		const binding = createFormBinding(element, model)
		try {
			const input = requireValue(element.querySelector('input'))
			expect(input.value).toBe('Ada')
			input.value = 'Grace'
			binding.read()
			element.requestSubmit()
			const receipt = requireValue(model.pending)
			expect(receipt.values.name).toBe('Grace')
			model.fill('name', 'Later edit')
			expect(model.accept(receipt)).toBe(true)
			expect(model.dirty).toBe(true)
			element.reset()
			expect(input.value).toBe('Grace')
			expect(model.dirty).toBe(false)
			binding.refresh()
			binding.destroy()
			expect(model.status).toBe('editing')
		} finally {
			binding.destroy()
			model.destroy()
			element.remove()
		}
	})

	it('edits, submits a native receipt, acknowledges its snapshot and restores that baseline', async () => {
		const element = document.createElement('form')
		element.innerHTML =
			'<label>Name<input name="name"></label><button>Save</button><button type="reset">Discard changes</button>'
		document.body.append(element)
		const model = createForm({
			fields: [{ name: 'name', control: 'text', default: 'Ada', rule: { required: true } }],
		})
		const binding = createFormBinding(element, model)
		try {
			const input = requireValue(element.querySelector('input'))
			await userEvent.fill(input, 'Grace')
			await userEvent.click(requireValue(element.querySelector('button')))
			const receipt = requireValue(model.pending)
			expect(receipt.values.name).toBe('Grace')
			await userEvent.fill(input, 'Later edit')
			expect(model.accept(receipt)).toBe(true)
			expect(model.dirty).toBe(true)
			await userEvent.click(requireValue(element.querySelector('button[type="reset"]')))
			expect(input.value).toBe('Grace')
			expect(model.dirty).toBe(false)
		} finally {
			binding.destroy()
			model.destroy()
			element.remove()
		}
	})

	it('executes browser StateScenario transitions sequentially against real FormBinding instances', async () => {
		const teardown = createTeardown()
		try {
			await expect(
				executeScenarios(buildBrowserStateScenarios(), () => {
					const harness = createBrowserScenarioHarness({ defer: true })
					teardown.add(() => harness.destroy())
					return harness
				}),
			).resolves.toBeUndefined()
		} finally {
			await teardown.destroy()
		}
	})

	it('matches every observed real FormBinding synchronization case against the form matrix', async () => {
		const matrix = parseMatrix('form', formMatrixMarkdown)
		const cases = await collectBrowserMatrixCases(BROWSER_MATRIX_SUBJECTS)
		const distinct = filterMatrixDistinct(cases)

		expect(distinct.length).toBe(cases.length)
		expect(scanMatrixCases(matrix, distinct, 'ruled')).toStrictEqual([])
		expect(scanMatrixCases(matrix, distinct, 'today')).toStrictEqual([])
	})

	it('matches every observed presentation change against the presentation matrix', () => {
		const matrix = parseMatrix('presentation', presentationMatrixMarkdown)
		const cases = PRESENTATION_SUBJECTS.map((subject) => drivePresentationCase(subject))

		expect(scanMatrixCases(matrix, cases, 'ruled')).toStrictEqual([])
		expect(scanMatrixCases(matrix, cases, 'today')).toStrictEqual([])
	})
})
