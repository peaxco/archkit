import { hideInText } from './hideInText.ts'

const DEEPEST_CAUSE = 5

type Described = {
	readonly type: string
	readonly message: string
	readonly stack: string
	readonly code?: string
	readonly cause?: Described
}

/**
 * What a log line says about an error. It picks known fields instead of removing secret ones: an error from a library
 * can carry the values it worked on in fields of its own.
 */
export function describeError(error: unknown, depth = 0): Described {
	if (!(error instanceof Error)) {
		return { type: typeof error, message: 'Something was thrown that is no Error', stack: '' }
	}
	const code = 'code' in error && typeof error.code === 'string' ? error.code : null
	return {
		type: error.name,
		message: hideInText(error.message),
		stack: hideInText(framesOf(error)),
		...(code === null ? {} : { code }),
		...(error.cause === undefined || depth === DEEPEST_CAUSE
			? {}
			: { cause: describeError(error.cause, depth + 1) }),
	}
}

/** The first lines of a stack are the message again. A frame can name an address, with its secrets. */
function framesOf({ stack = '' }: Error): string {
	return stack
		.split('\n')
		.filter(line => /^\s+at /.test(line))
		.join('\n')
}
