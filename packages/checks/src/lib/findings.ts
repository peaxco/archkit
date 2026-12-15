export type Finding = {
	readonly rule: string
	readonly file: string
	readonly line: number
	readonly message: string
	readonly fix: string
}

/** Only notApplicable is fine in CI. With the others, a check that should have run didn't. */
export type SkipCause = 'notApplicable' | 'toolMissing' | 'nothingToCompareWith'

export type CheckResult =
	| { readonly status: 'passed'; readonly check: string }
	| { readonly status: 'failed'; readonly check: string; readonly findings: readonly Finding[] }
	| { readonly status: 'skipped'; readonly check: string; readonly cause: SkipCause; readonly reason: string }

export function toResult(check: string, findings: readonly Finding[]): CheckResult {
	return findings.length === 0 ? { status: 'passed', check } : { status: 'failed', check, findings }
}

export function skipped(check: string, cause: SkipCause, reason: string): CheckResult {
	return { status: 'skipped', check, cause, reason }
}
