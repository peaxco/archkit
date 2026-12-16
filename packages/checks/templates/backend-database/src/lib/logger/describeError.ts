import { hideInText } from './hideInText.ts'

const DEEPEST_CAUSE = 5
/** Postgres repeats the wrong value in the message of these, such as: invalid input syntax for type uuid: "...". */
const REPEATS_VALUE = /^22[0-9A-Z]{3}$/

type Described = {
	readonly type: string
	readonly message: string
	readonly stack: string
	readonly code?: string
	readonly cause?: Described
}

/**
 * The database's version of describeError: it knows what Drizzle and Postgres put into their errors.
 *
 * What a log line says about an error. It picks known fields instead of removing secret ones: a failed query carries its
 * parameters in the message, the stack and a field of its own, and Postgres repeats whole values in "detail".
 */
export function describeError(error: unknown, depth = 0): Described {
	if (!(error instanceof Error)) {
		return { type: typeof error, message: 'Something was thrown that is no Error', stack: '' }
	}
	const code = 'code' in error && typeof error.code === 'string' ? error.code : null
	return {
		type: error.name,
		message: messageOf(error, code),
		stack: hideInText(framesOf(error)),
		...(code === null ? {} : { code }),
		...(error.cause === undefined || depth === DEEPEST_CAUSE
			? {}
			: { cause: describeError(error.cause, depth + 1) }),
	}
}

function messageOf(error: Error, code: string | null): string {
	// Drizzle's own error. The one from Postgres is its cause, and has a code.
	if ('query' in error && code === null) {
		return `Failed query: ${String(error.query)}`
	}
	return code !== null && REPEATS_VALUE.test(code) ? 'A value does not fit its column' : hideInText(error.message)
}

/** The first lines of a stack are the message again. A frame can name an address, with its secrets. */
function framesOf({ stack = '' }: Error): string {
	return stack
		.split('\n')
		.filter(line => /^\s+at /.test(line))
		.join('\n')
}
