const TEXTS: ReadonlyMap<string, string> = new Map([
	['UNAUTHENTICATED', 'Sign in again to save this.'],
	['DRAFT_ALREADY_SENT', 'This was sent already, so it can’t be changed any more.'],
])

/** What a person reads. A code that this version doesn't know gets a general sentence. */
export function describeChangeDraftError(code: string): string {
	return TEXTS.get(code) ?? 'This could not be saved. Please try again.'
}
