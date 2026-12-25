import { isBuiltin } from 'node:module'
import path from 'node:path'

import { z } from 'zod'

import { parseJson } from '../../lib/parseJson.ts'
import { RULES_FILE, textOf } from '../../lib/rulePackages.ts'

/** The newest format this archkit reads. It goes up only when a field changes its meaning. */
const FORMAT = 1

/** A module as an import names it: nodemailer, @scope/name/part or node:fs. Never a path. */
const MODULE = /^(?:[a-z]+:)?(?:@[a-z0-9~-][\w.~-]*\/)?[a-z0-9~-][\w.~-]*(?:\/[\w.~-]+)*$/i
const NAME = /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u

const moduleName = z.string().regex(MODULE, 'Name a module as an import does, such as "nodemailer"')
const names = z.array(z.string().regex(NAME, 'Name an export')).min(1)

const useInstead = z.strictObject({
	id: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, 'Use kebab-case'),
	modules: z.array(z.strictObject({ name: moduleName, only: names.optional() })).min(1),
	use: z.strictObject({ entry: moduleName, names }),
	/** Printed in every finding, where an agent reads it as well. */
	reason: z
		.string()
		.min(10, 'Say why the replacement is better')
		.max(200, 'Say it in one sentence')
		.refine(text => text === printable(text), 'Write it on one line, without control characters'),
})

const rulesSchema = z.strictObject({
	$schema: z.string().optional(),
	version: z.literal(FORMAT),
	useInstead: z
		.array(useInstead)
		.min(1)
		.refine(rules => new Set(rules.map(({ id }) => id)).size === rules.length, 'Two rules have the same id'),
})

export type UseInstead = z.infer<typeof useInstead>

export type RulesFile =
	| { readonly status: 'read'; readonly rules: readonly UseInstead[] }
	| { readonly status: 'missing' }
	| { readonly status: 'newer'; readonly version: number }
	| { readonly status: 'invalid'; readonly problem: string }

/** The rules that the package called name has in this folder. */
export function readRules(folder: string, name: string): RulesFile {
	const text = textOf(path.join(folder, RULES_FILE))
	if (text === null) {
		return { status: 'missing' }
	}
	const json = parseJson(text)
	const format = z.looseObject({ version: z.int() }).safeParse(json)
	// First of all, because a newer format may look like a mistake in this one.
	if (format.success && format.data.version > FORMAT) {
		return { status: 'newer', version: format.data.version }
	}
	const parsed = rulesSchema.safeParse(json)
	if (!parsed.success) {
		return { status: 'invalid', problem: json === null ? 'It is not JSON.' : describeProblems(parsed.error) }
	}
	const foreign = parsed.data.useInstead.find(({ use }) => !isPartOf(use.entry, name))
	return foreign === undefined
		? { status: 'read', rules: parsed.data.useInstead }
		: {
				status: 'invalid',
				problem: `"${foreign.id}" replaces a module with ${foreign.use.entry}, which is not in ${name}.`,
			}
}

/** Whether an import of specifier reaches this module: itself, or something inside it. node:fs and fs are the same. */
export function isPartOf(specifier: string, module: string): boolean {
	const [asked, owner] = [withoutScheme(specifier), withoutScheme(module)]
	return asked === owner || asked.startsWith(`${owner}/`)
}

/** node:sqlite stays as it is: without node: it is a package from npm. */
function withoutScheme(name: string): string {
	const bare = name.replace(/^node:/, '')
	return isBuiltin(bare) ? bare : name
}

const SHOWN_PROBLEMS = 10
const LONGEST_PROBLEM = 200

/** One line for each problem. They repeat words of the file, such as the name of a field, and an agent reads them. */
function describeProblems({ issues }: z.ZodError): string {
	return issues
		.slice(0, SHOWN_PROBLEMS)
		.map(({ message, path: at }) => {
			const text = printable(at.length === 0 ? message : `${message} (${at.join('.')})`)
			return text.length > LONGEST_PROBLEM ? `${text.slice(0, LONGEST_PROBLEM)}…` : text
		})
		.join('\n')
}

/** Without line breaks, and without characters that nobody sees or that a terminal obeys. */
function printable(text: string): string {
	return text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')
}
