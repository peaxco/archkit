/** Compares the lowest version two ranges such as ^1.2.3 allow. Anything else, such as workspace:^, is left alone. */
export function isLower(range: string, than: string): boolean {
	const a = versionOf(range)
	const b = versionOf(than)
	if (a === null || b === null) {
		return false
	}
	const index = a.findIndex((part, at) => part !== b[at])
	return index !== -1 && (a[index] ?? 0) < (b[index] ?? 0)
}

function versionOf(range: string): number[] | null {
	const match = /^[\^~]?(\d+)\.(\d+)\.(\d+)$/.exec(range.trim())
	return match === null ? null : match.slice(1).map(Number)
}
