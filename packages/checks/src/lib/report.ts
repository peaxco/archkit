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
			const inCi = strictness === 'local' && isFailure(result, 'ci') ? ' (fails in CI)' : ''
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

/** One line at the end: how many checks ended which way, and how long it all took. */
export function summarize(results: readonly CheckResult[], strictness: 'local' | 'ci', durationMs: number): string {
	const count = (status: CheckResult['status']) => results.filter(result => result.status === status).length
	const parts = [
		[count('crashed'), 'crashed'],
		[count('failed'), 'failed'],
		[results.filter(result => result.status === 'skipped' && isFailure(result, 'ci')).length, 'would fail in CI'],
		[count('skipped'), 'skipped'],
		[count('passed'), 'passed'],
	] as const
	const shown = parts.filter(([number], index) => number > 0 && (index !== 2 || strictness === 'local'))
	return `${shown.map(([number, word]) => `${number} ${word}`).join(', ') || 'Nothing to check'} in ${seconds(durationMs)}`
}

function seconds(durationMs: number): string {
	return `${(durationMs / 1000).toFixed(1)}s`
}
