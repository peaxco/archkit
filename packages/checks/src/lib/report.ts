import { notReachable } from '../utils/notReachable.ts'

import type { CheckResult, Finding } from './findings.ts'

const SHOWN_PER_CHECK = 25

type Shown = {
	/** How long the check took, shown after its name. */
	readonly durationMs?: number
	/** Locally, a skip that would fail in CI says so. */
	readonly strictness?: 'local' | 'ci'
}

export function describe(result: CheckResult, { durationMs, strictness }: Shown = {}): string {
	const took = durationMs === undefined ? '' : ` (${seconds(durationMs)})`
	switch (result.status) {
		case 'passed':
			return `  ok      ${result.check}${took}`
		case 'skipped': {
			const inCi = strictness === undefined || !isFailure(result, 'ci') ? '' : CI_SKIP[strictness]
			return `  skipped ${result.check}${took}: ${result.reason}${inCi}`
		}
		case 'failed':
			return [
				`  FAILED  ${result.check} (${result.findings.length})${took}`,
				...result.findings.slice(0, SHOWN_PER_CHECK).map(describeFinding),
				...more(result.findings),
			].join('\n')
		case 'crashed':
			return [
				`  CRASHED ${result.check}${took}`,
				`    ${result.error.replaceAll('\n', '\n    ')}`,
				'    This is a bug in archkit, not in the project. Report it with this output.',
			].join('\n')
		default:
			return notReachable(result)
	}
}

function describeFinding({ rule, file, line, message, fix }: Finding): string {
	return `    ${file}:${line}  ${rule}\n      ${message.replaceAll('\n', '\n      ')}\n      Fix: ${fix}`
}

function more(findings: readonly Finding[]): string[] {
	const hidden = findings.length - SHOWN_PER_CHECK
	return hidden > 0 ? [`    ... and ${hidden} more. Use --json to see all.`] : []
}

/** In CI a check that couldn't run is a failure: otherwise it could disappear without anyone noticing. */
export function isFailure(result: CheckResult, strictness: 'local' | 'ci'): boolean {
	return (
		result.status === 'failed' ||
		result.status === 'crashed' ||
		(strictness === 'ci' && result.status === 'skipped' && result.cause !== 'notApplicable')
	)
}

/** A skip that CI counts as a failure: in a local run it only warns, in CI it is why the run failed. */
const CI_SKIP = { local: ' (fails in CI)', ci: ' (this fails the run in CI)' } as const

/**
 * One line at the end: how many checks ended which way, and how long it all took. In CI a skip that fails the run is
 * counted as failed, so the line agrees with the exit code.
 */
export function summarize(results: readonly CheckResult[], strictness: 'local' | 'ci', durationMs: number): string {
	const count = (status: CheckResult['status']) => results.filter(result => result.status === status).length
	const failingSkips = results.filter(result => result.status === 'skipped' && isFailure(result, 'ci')).length
	const parts =
		strictness === 'ci'
			? [
					[count('crashed'), 'crashed'],
					[count('failed'), 'failed'],
					[failingSkips, 'failed by being skipped'],
					[count('skipped') - failingSkips, 'skipped'],
					[count('passed'), 'passed'],
				]
			: [
					[count('crashed'), 'crashed'],
					[count('failed'), 'failed'],
					[failingSkips, 'would fail in CI'],
					[count('skipped'), 'skipped'],
					[count('passed'), 'passed'],
				]
	const shown = parts.filter(([number]) => Number(number) > 0)
	return `${shown.map(([number, word]) => `${number} ${word}`).join(', ') || 'Nothing to check'} in ${seconds(durationMs)}`
}

function seconds(durationMs: number): string {
	return `${(durationMs / 1000).toFixed(1)}s`
}
