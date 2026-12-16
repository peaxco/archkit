import type { ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/** At the start of a line of a comment. TypeScript also accepts a third slash. */
const SUPPRESSION = /^[\s/*]*@(ts-nocheck|ts-expect-error)\b[\s:*-]*(.*)$/m
const SHORTEST_REASON = 10
/** fallow's own comment for a whole file. It would let through what the file gains later too, such as a new security sink. */
const FALLOW_FILE = /^[\s/*]*fallow-ignore-file\b/

/** Comments that silence the compiler, or fallow for a whole file. Biome refuses @ts-ignore. */
export function checkSuppressions({ file, comments }: ParsedFile): Finding[] {
	return comments.flatMap(({ text, line }) => {
		if (FALLOW_FILE.test(text)) {
			return [{ rule: 'setup/fallow', file, line, ...TEXTS.fallowFile }]
		}
		const [, name, reason = ''] = SUPPRESSION.exec(text) ?? []
		if (name === undefined || (name === 'ts-expect-error' && reason.trim().length >= SHORTEST_REASON)) {
			return []
		}
		return [{ rule: 'setup/typescript', file, line, ...TEXTS[name === 'ts-nocheck' ? 'file' : 'line'] }]
	})
}

const TEXTS = {
	fallowFile: {
		message:
			'fallow-ignore-file switches a fallow rule off for this whole file, also for what is added to it later.',
		fix: 'Suppress the one line instead: // fallow-ignore-next-line <rule> -- <reason>',
	},
	file: { message: '@ts-nocheck switches the type check off for this file.', fix: 'Remove the comment.' },
	line: {
		message: '@ts-expect-error hides a type error, and nobody says why.',
		fix: 'Fix the type. If the compiler is really wrong, give the reason on the same line.',
	},
}
