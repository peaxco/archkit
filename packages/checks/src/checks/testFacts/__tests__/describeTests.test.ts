import { expect, it } from 'vitest'

import { describeTests } from '../describeTests.ts'

const file = (name: string, change: 'changed' | 'unchanged', count: number) => ({
	file: name,
	change,
	tests: Array.from({ length: count }, (_, index) => ({ name: `${name} ${index}`, line: index + 1 })),
})
const FLAGGED = {
	status: 'failed',
	check: 'testFacts',
	findings: [{ rule: 'tests/no-assertion', file: 'flagged', line: 1, message: '', fix: '' }],
} as const

it('names every test of a small project', () => {
	expect(describeTests([file('old', 'unchanged', 1)], { status: 'passed', check: 'testFacts' })).toBe(
		'1 tests in 1 files\n  old (1)\n    1  old 0',
	)
})

it('names in a big project only the tests of changed and flagged files', () => {
	const files = [file('old', 'unchanged', 100), file('new', 'changed', 1), file('flagged', 'unchanged', 1)]
	expect(describeTests(files, FLAGGED)).toBe(
		[
			'102 tests in 3 files',
			'  old (100)',
			'  new (1, changed here)',
			'    1  new 0',
			'  flagged (1)',
			'    1  flagged 0',
		].join('\n'),
	)
})
