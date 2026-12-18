import { expect, it } from 'vitest'

import { isLower } from '../isLower.ts'

it.each([
	['^2.0.0', '^2.6.11', true],
	['^2.6.11', '^2.6.11', false],
	['^3.0.0', '^2.6.11', false],
	['~1.9.9', '^1.10.0', true],
	['workspace:^', '^1.0.0', false],
	['latest', '^1.0.0', false],
])('%s is lower than %s: %s', (range, than, expected) => {
	expect(isLower(range, than)).toBe(expected)
})
