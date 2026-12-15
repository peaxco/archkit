import { pino } from 'pino'
import type { Logger as PinoLogger } from 'pino'

import { hideInText } from './hideInText.ts'
import { hideSecrets } from './hideSecrets.ts'

type Fields = Readonly<Record<string, unknown>>

/** Fields need a text, and an error is never the first argument: pino would copy its message, with the values in it. */
type Write = { (text: string): void; (fields: Fields, text: string): void }

export type Logger = {
	readonly debug: Write
	readonly info: Write
	readonly warn: Write
	readonly error: Write
	readonly child: (fields: Fields) => Logger
}
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent'

const formatters = { level: (label: string) => ({ level: label }) }
/** describeError has done this already, and pino would join its message with the one of its cause. */
const serializers = { err: (described: unknown) => described }

/** One JSON object per line on stdout, which is what cloud log tools read. */
export function createLogger(level: LogLevel): Logger {
	// Cloudflare Workers gets pino's browser build, which would otherwise print objects instead of JSON.
	return withoutSecrets(pino({ level, formatters, serializers, browser: { formatters, write: writeLine } }))
}

/** Every field and text loses its secrets before pino sees it, in both builds and also in child(). */
function withoutSecrets(logger: PinoLogger): Logger {
	const write =
		(level: 'debug' | 'info' | 'warn' | 'error'): Write =>
		(first: string | Fields, text?: string) => {
			if (typeof first === 'string') {
				logger[level](hideInText(first))
			} else {
				logger[level](hideSecrets(first), hideInText(text ?? ''))
			}
		}
	return {
		debug: write('debug'),
		info: write('info'),
		warn: write('warn'),
		error: write('error'),
		child: fields => withoutSecrets(logger.child(hideSecrets(fields))),
	}
}

function writeLine(line: object): void {
	// biome-ignore lint/suspicious/noConsole: Workers has no stdout, and its log tools read console.
	console.log(JSON.stringify(line))
}
