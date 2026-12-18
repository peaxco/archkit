/** The same text, whatever line endings a checkout gave it: git turns LF into CRLF on Windows with core.autocrlf. */
export function isSameText(a: string, b: string): boolean {
	return a.replaceAll('\r\n', '\n') === b.replaceAll('\r\n', '\n')
}

/**
 * Line numbers by offset, from 1. The starts of the lines are found once, so a file with many findings or imports isn't
 * read from the top again for each one.
 */
export function lineIndex(text: string): (offset: number) => number {
	const starts = [0]
	for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) {
		starts.push(at + 1)
	}
	return offset => {
		let low = 0
		let high = starts.length - 1
		while (low < high) {
			const middle = Math.ceil((low + high) / 2)
			if ((starts[middle] ?? 0) <= offset) {
				low = middle
			} else {
				high = middle - 1
			}
		}
		return low + 1
	}
}
