import { expect, it } from 'vitest'

import { isFailure } from '../report.ts'
import type { CheckResult, SkipCause } from '../findings.ts'

const skipped = (cause: SkipCause): CheckResult => ({ status: 'skipped', check: 'x', cause, reason: 'r' })

it.each([
	['toolMissing', 'local', false],
	['toolMissing', 'ci', true],
	['nothingToCompareWith', 'local', false],
	['nothingToCompareWith', 'ci', true],
	['notApplicable', 'ci', false],
] as const)('a check skipped with %s fails %s: %s', (cause, strictness, expected) => {
	expect(isFailure(skipped(cause), strictness)).toBe(expected)
})
