import type { ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/** At the start of a line of a comment. TypeScript also accepts a third slash. */
const SUPPRESSION = /^[\s/*]*@(ts-nocheck|ts-expect-error)\b[\s:*-]*(.*)$/m
const SHORTEST_REASON = 10
/** fallow's own comment for a whole file. It would let through what the file gains later too, such as a new security sink. */
const FALLOW_FILE = /^[\s/*]*fallow-ignore-file\b/
/** A comment for one line, with the rules it names in front of the reason. */
const FALLOW_LINE = /^[\s/*]*fallow-ignore-next-line\b(.*?)(?:--.*)?$/s
const CYCLES = /\b(?:circular-dependenc(?:y|ies)|re-export-cycles?|package-cycles?)\b/

/** Comments that silence the compiler, or more of fallow than one finding. Biome refuses @ts-ignore. */
export function checkSuppressions({ file, comments }: ParsedFile): Finding[] {
	return comments.flatMap(({ text, line }) => {
		const fallow = silencedInFallow(text)
		if (fallow !== null) {
			return [{ rule: 'setup/fallow', file, line, ...TEXTS[fallow] }]
		}
		const compiler = silencedInCompiler(text)
		return compiler === null ? [] : [{ rule: 'setup/typescript', file, line, ...TEXTS[compiler] }]
	})
}

function silencedInFallow(text: string): 'cycle' | 'everyRule' | 'fallowFile' | null {
	if (FALLOW_FILE.test(text)) {
		return 'fallowFile'
	}
	const rules = FALLOW_LINE.exec(text)?.[1]
	if (rules === undefined) {
		return null
	}
	if (CYCLES.test(rules)) {
		return 'cycle'
	}
	// Without a name it silences every rule, and so a cycle too.
	return rules.trim() === '' ? 'everyRule' : null
}

function silencedInCompiler(text: string): 'file' | 'line' | null {
	const [, name, reason = ''] = SUPPRESSION.exec(text) ?? []
	if (name === undefined || (name === 'ts-expect-error' && reason.trim().length >= SHORTEST_REASON)) {
		return null
	}
	return name === 'ts-nocheck' ? 'file' : 'line'
}

const TEXTS = {
	fallowFile: {
		message:
			'fallow-ignore-file switches a fallow rule off for this whole file, also for what is added to it later.',
		fix: 'Suppress the one line instead: // fallow-ignore-next-line <rule> -- <reason>',
	},
	cycle: {
		message: 'This comment hides files that import each other in a circle. No reason makes that right.',
		fix: 'Move what both files need into a third one, or pass it in as an argument.',
	},
	everyRule: {
		message: 'This comment names no rule, so it silences all of them for the next line.',
		fix: 'Name the one that is wrong here: // fallow-ignore-next-line <rule> -- <reason>',
	},
	file: { message: '@ts-nocheck switches the type check off for this file.', fix: 'Remove the comment.' },
	line: {
		message: '@ts-expect-error hides a type error, and nobody says why.',
		fix: 'Fix the type. If the compiler is really wrong, give the reason on the same line.',
	},
}
