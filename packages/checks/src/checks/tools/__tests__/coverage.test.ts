import { expect, it } from 'vitest'

import { BACKEND, createProject } from '../../../testing/createProject.ts'
import { coverage, crapFindings } from '../coverage.ts'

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

it('reports only the functions that measured coverage puts over the CRAP limit', () => {
	const output = [
		'health-score:100.0:A',
		'high-complexity:src/a.ts:17:describeError:cyclomatic=7,cognitive=6,severity=moderate,exceeded=crap,crap=31.2',
		'high-complexity:src/b.ts:4:parse:cyclomatic=18,cognitive=9,severity=high,exceeded=cyclomatic+crap,crap=40.0',
		'high-complexity:src/c.ts:9:render:cyclomatic=16,cognitive=20,severity=high,exceeded=cyclomatic,crap=16.0',
		'file-score:src/a.ts:mi=91.7,crap_max=31.2',
	].join('\n')
	expect(crapFindings(output, '/app')).toMatchObject([
		{
			rule: 'coverage/crap',
			file: 'src/a.ts',
			line: 17,
			message: expect.stringMatching(/^describeError .*CRAP 31.2/),
		},
		{ rule: 'coverage/crap', file: 'src/b.ts', line: 4, message: expect.stringMatching(/^parse .*CRAP 40.0/) },
	])
})
