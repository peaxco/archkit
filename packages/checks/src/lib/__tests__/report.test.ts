import { expect, it } from 'vitest'

import { describe, isFailure, summarize } from '../report.ts'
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

it('fails a check that crashed, and shows why', () => {
	const result: CheckResult = { status: 'crashed', check: 'layers', error: 'TypeError: boom\n    at x' }
	expect(isFailure(result, 'local')).toBe(true)
	expect(describe(result)).toContain('CRASHED layers')
	expect(describe(result)).toContain('TypeError: boom')
})

it('says how long a check took, and which local skips CI would fail', () => {
	const missing: CheckResult = { status: 'skipped', check: 'secrets', cause: 'toolMissing', reason: 'no gitleaks' }
	expect(describe(missing, { durationMs: 1234, strictness: 'local' })).toBe(
		'  skipped secrets (1.2s): no gitleaks (fails in CI)',
	)
	expect(describe(missing, { strictness: 'ci' })).toBe('  skipped secrets: no gitleaks (this fails the run in CI)')
})

it('adds up a run in one line', () => {
	const results: CheckResult[] = [
		{ status: 'passed', check: 'a' },
		{ status: 'passed', check: 'b' },
		{ status: 'failed', check: 'c', findings: [] },
		{ status: 'skipped', check: 'd', cause: 'toolMissing', reason: 'r' },
		{ status: 'skipped', check: 'e', cause: 'notApplicable', reason: 'r' },
	]
	expect(summarize(results, 'local', 23_456)).toBe('1 failed, 1 would fail in CI, 2 skipped, 2 passed in 23.5s')
	expect(summarize(results, 'ci', 100)).toBe('1 failed, 1 failed by being skipped, 1 skipped, 2 passed in 0.1s')
})
