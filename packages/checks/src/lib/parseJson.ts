/** Null when it isn't JSON. A schema then says what is missing. */
export function parseJson(text: string): unknown {
	try {
		return JSON.parse(text)
	} catch {
		return null
	}
}
