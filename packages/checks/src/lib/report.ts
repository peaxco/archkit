import { notReachable } from '../utils/notReachable.ts'

import type { CheckResult, Finding } from './findings.ts'

const SHOWN_PER_CHECK = 25

export function describe(result: CheckResult): string {
	switch (result.status) {
		case 'passed':
			return `  ok      ${result.check}`
		case 'skipped':
			return `  skipped ${result.check}: ${result.reason}`
		case 'failed':
			return [
				`  FAILED  ${result.check} (${result.findings.length})`,
				...result.findings.slice(0, SHOWN_PER_CHECK).map(describeFinding),
				...more(result.findings),
			].join('\n')
		case 'crashed':
			return [
				`  CRASHED ${result.check}`,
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
