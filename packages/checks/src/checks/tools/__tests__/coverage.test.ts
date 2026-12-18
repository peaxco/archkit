import { expect, it } from 'vitest'

import { BACKEND, createProject } from '../../../testing/createProject.ts'
import { coverage } from '../coverage.ts'

it('skips a project without tests', () => {
	expect(coverage(createProject(BACKEND, { 'src/a.ts': 'export const a = 1\n' }))).toMatchObject({
		status: 'skipped',
		reason: 'Nothing to check yet',
	})
})

it('skips when the tests check did not run the unit tests', () => {
	const project = createProject(BACKEND, { 'src/__tests__/a.test.ts': 'export const a = 1\n' })
	expect(coverage(project)).toMatchObject({ status: 'skipped', reason: expect.stringMatching(/did not run/) })
})

it('skips the top of a monorepo, which has no code of its own', () => {
	expect(coverage(createProject({ kind: 'monorepo' }, {}))).toMatchObject({ status: 'skipped' })
})
