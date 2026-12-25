type Version = { readonly numbers: readonly number[]; readonly early: readonly string[] }

/** Compares the lowest version two ranges such as ^1.2.3 allow. Anything else, such as workspace:^, is left alone. */
export function isLower(range: string, than: string): boolean {
	const a = versionOf(range)
	const b = versionOf(than)
	if (a === null || b === null) {
		return false
	}
	const difference = firstDifference(a.numbers, b.numbers, (one, other) => one - other)
	return difference === 0 ? isEarlier(a.early, b.early) : difference < 0
}

/** 1.0.0-rc.7 has the numbers 1, 0 and 0, and is an early version of 1.0.0: rc, 7. */
function versionOf(range: string): Version | null {
	const match = /^[\^~]?(\d+)\.(\d+)\.(\d+)(?:-([\w.-]+))?$/.exec(range.trim())
	if (match === null) {
		return null
	}
	const [, major, minor, patch, early] = match
	return { numbers: [major, minor, patch].map(Number), early: early?.split('.') ?? [] }
}

function isEarlier(a: readonly string[], b: readonly string[]): boolean {
	if (a.length === 0 || b.length === 0) {
		return a.length > b.length
	}
	const difference = firstDifference(a, b, comparePart)
	return difference === 0 ? a.length < b.length : difference < 0
}

/** A number comes before a word: rc.2, rc.10, rc.next. */
function comparePart(a: string, b: string): number {
	const [one, other] = [Number(a), Number(b)]
	if (Number.isNaN(one) && Number.isNaN(other)) {
		return a < b ? -1 : Number(a > b)
	}
	if (Number.isNaN(one) || Number.isNaN(other)) {
		return Number.isNaN(one) ? 1 : -1
	}
	return one - other
}

function firstDifference<Part>(a: readonly Part[], b: readonly Part[], compare: (a: Part, b: Part) => number): number {
	for (const [index, part] of a.entries()) {
		const other = b[index]
		const difference = other === undefined ? 0 : compare(part, other)
		if (difference !== 0) {
			return difference
		}
	}
	return 0
}
