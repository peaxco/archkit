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
	/** The check itself threw: a bug in archkit, not in the project. The other checks still run. */
	| { readonly status: 'crashed'; readonly check: string; readonly error: string }

export function toResult(check: string, findings: readonly Finding[]): CheckResult {
	return findings.length === 0 ? { status: 'passed', check } : { status: 'failed', check, findings }
}

export function skipped(check: string, cause: SkipCause, reason: string): CheckResult {
	return { status: 'skipped', check, cause, reason }
}

export function crashed(check: string, error: unknown): CheckResult {
	const text = error instanceof Error ? (error.stack ?? error.message) : String(error)
	return { status: 'crashed', check, error: text }
}
