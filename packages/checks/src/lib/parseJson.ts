/** Null when it isn't JSON. A schema then says what is missing. */
export function parseJson(text: string): unknown {
	try {
		return JSON.parse(text)
	} catch {
		return null
	}
}

/**
 * Null when it isn't JSON with comments, as tsconfig.json and biome.json may be: // and /* *\/ comments and commas
 * before a closing bracket are left out. Inside strings they stay.
 */
export function parseJsonc(text: string): unknown {
	let plain = ''
	for (let at = 0; at < text.length; ) {
		const end = text[at] === '"' ? stringEnd(text, at) : commentEnd(text, at)
		if (end === null) {
			plain = `${isClosing(text[at]) ? withoutLastComma(plain) : plain}${text[at]}`
			at++
		} else {
			plain += text[at] === '"' ? text.slice(at, end) : ''
			at = end
		}
	}
	return parseJson(plain)
}

function isClosing(char: string | undefined): boolean {
	return char === '}' || char === ']'
}

function withoutLastComma(text: string): string {
	const trimmed = text.trimEnd()
	return trimmed.endsWith(',') ? trimmed.slice(0, -1) : text
}

/** The offset after the comment that starts at start, or null when none starts there. */
function commentEnd(text: string, start: number): number | null {
	if (text.startsWith('//', start)) {
		const end = text.indexOf('\n', start)
		return end === -1 ? text.length : end
	}
	if (text.startsWith('/*', start)) {
		const end = text.indexOf('*/', start + 2)
		return end === -1 ? text.length : end + 2
	}
	return null
}

/** The offset after the string that starts at start. */
function stringEnd(text: string, start: number): number {
	for (let at = start + 1; at < text.length; at++) {
		if (text[at] === '\\') {
			at++
		} else if (text[at] === '"') {
			return at + 1
		}
	}
	return text.length
}
