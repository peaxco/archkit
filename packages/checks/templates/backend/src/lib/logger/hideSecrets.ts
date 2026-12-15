import { describeError } from './describeError.ts'
import { hideInText } from './hideInText.ts'
import { isSecretName } from './isSecretName.ts'

/** pino prints nothing deeper than this either. */
const DEEPEST = 5

/** Replaces the value of each secret, at any depth, and describes errors without the values in them. */
export function hideSecrets(fields: object, depth = 0): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(fields).map(([name, value]: [string, unknown]) => [
			name,
			isSecretName(name) ? '[Redacted]' : tidy(value, depth + 1),
		]),
	)
}

function tidy(value: unknown, depth: number): unknown {
	if (typeof value === 'string') {
		return hideInText(value)
	}
	// JSON has no such number, and JSON.stringify would throw.
	if (typeof value === 'bigint') {
		return String(value)
	}
	if (value instanceof Error) {
		return describeError(value)
	}
	return typeof value === 'object' && value !== null ? tidyObject(value, depth) : value
}

function tidyObject(value: object, depth: number): unknown {
	// Also ends an object that contains itself.
	if (depth > DEEPEST) {
		return '[Object]'
	}
	if (Array.isArray(value)) {
		return isSecretPair(value) ? [value[0], '[Redacted]'] : value.map(item => tidy(item, depth + 1))
	}
	// A Date or a URL knows itself what it looks like in JSON.
	if ('toJSON' in value && typeof value.toJSON === 'function') {
		return tidy(value.toJSON(), depth + 1)
	}
	return hideSecrets(value, depth)
}

/** Headers are often a list of pairs: [['cookie', 'sid=...']]. */
function isSecretPair(value: readonly unknown[]): boolean {
	const [name] = value
	return value.length === 2 && typeof name === 'string' && isSecretName(name)
}
