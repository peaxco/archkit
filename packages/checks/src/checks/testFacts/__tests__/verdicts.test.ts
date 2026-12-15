import { expect, it } from 'vitest'

import { countVerdicts } from '../verdicts.ts'

const FILES = [
	{ file: 'a.test.ts', change: 'changed', tests: [{ line: 3 }, { line: 9 }] },
	{ file: 'b.test.ts', change: 'unchanged', tests: [{ line: 5 }, { line: 7 }] },
] as const

it('adds up one verdict for each test', () => {
	expect(countVerdicts('keep a.test.ts:3\n\nfix   a.test.ts:9\n', FILES)).toEqual({
		status: 'counted',
		summary: '2 read of 4 · keep 1 · fix 1 · split 0 · delete 0',
	})
})

it('asks only for the tests that were read in a file that did not change', () => {
	expect(countVerdicts('delete b.test.ts:7', FILES)).toEqual({
		status: 'counted',
		summary: '1 read of 4 · keep 0 · fix 0 · split 0 · delete 1',
	})
})

it.each([
	['an unknown verdict', 'good b.test.ts:5', `"good b.test.ts:5" doesn't start with keep, fix, split, delete.`],
	['a test that is not there', 'keep b.test.ts:5\nkeep b.test.ts:6', 'There is no test at b.test.ts:6.'],
	['a test with two verdicts', 'keep b.test.ts:5\nfix b.test.ts:5', 'b.test.ts:5 has two verdicts.'],
	['a forgotten test', 'keep a.test.ts:3', 'a.test.ts:9 has no verdict, but other tests in that changed file do.'],
	['nothing', '', 'Give one "<verdict> <file>:<line>" for each test.'],
])('refuses %s', (_name, input, problem) => {
	expect(countVerdicts(input, FILES)).toEqual({ status: 'incomplete', problems: [problem] })
})
