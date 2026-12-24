import path from 'node:path'

import { z } from 'zod'

import { parseFile } from '../../lib/ast.ts'
import { parseJson } from '../../lib/parseJson.ts'
import { isGenerated, sourceFiles } from '../../lib/project.ts'
import { run } from '../../lib/run.ts'
import type { Config } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { checkSuppressions } from './suppressions.ts'

const REQUIRED_FLAGS = [
	'strict',
	'noUncheckedIndexedAccess',
	'exactOptionalPropertyTypes',
	'noImplicitReturns',
	'noFallthroughCasesInSwitch',
	'noPropertyAccessFromIndexSignature',
	'verbatimModuleSyntax',
	'erasableSyntaxOnly',
] as const

/** Parts of "strict". Each can be switched off again while "strict" still says true. */
const PARTS_OF_STRICT = [
	'alwaysStrict',
	'noImplicitAny',
	'noImplicitThis',
	'strictBindCallApply',
	'strictBuiltinIteratorReturn',
	'strictFunctionTypes',
	'strictNullChecks',
	'strictPropertyInitialization',
	'useUnknownInCatchVariables',
] as const

const CONFIG = 'tsconfig.json'

const shownConfig = z.looseObject({
	compilerOptions: z.record(z.string(), z.unknown()),
	files: z.array(z.string()).default([]),
})
type ShownConfig = z.infer<typeof shownConfig>

export function checkTypescript(project: Project): Finding[] {
	const { root } = project
	const result = run(root, 'tsc', ['--showConfig', '-p', '.'])
	if (result.status === 'missing') {
		return [finding(CONFIG, 'TypeScript is not installed.', 'yarn add -D typescript')]
	}
	const parsed = shownConfig.safeParse(parseJson(result.stdout))
	if (!parsed.success) {
		return [finding(CONFIG, `tsconfig.json can't be read: ${result.output.slice(0, 200)}`, 'Fix tsconfig.json.')]
	}
	const sources = [...sourceFiles(project), ...scriptFiles(project)]
	return [
		...checkOptions(parsed.data),
		...checkPlace(parsed.data, project.config),
		...checkCoverage(parsed.data, sources),
		...sources.flatMap(file => checkSuppressions(parseFile(root, file))),
	]
}

/** Nobody tests a script that a person runs by hand, so the type check is all that looks at it. */
function scriptFiles({ files, config }: Project): string[] {
	return files.filter(file => file.startsWith('scripts/') && /\.[cm]?tsx?$/.test(file) && !isGenerated(config, file))
}

function checkOptions({ compilerOptions }: ShownConfig): Finding[] {
	const off = [
		...REQUIRED_FLAGS.filter(flag => compilerOptions[flag] !== true),
		...PARTS_OF_STRICT.filter(flag => compilerOptions[flag] === false),
	].map(flag => finding(CONFIG, `"${flag}" is off.`, 'Set it to true, as archkit init writes it.'))
	if (compilerOptions['noCheck'] !== true) {
		return off
	}
	return [...off, finding(CONFIG, '"noCheck" switches the type check off.', 'Remove it.')]
}

/** With the DOM's types, code that needs a browser compiles in a library that also runs without one. */
export function acceptsLib(config: Config, lib: readonly string[]): boolean {
	return config.kind !== 'library' || config.runsIn === 'browser' || !lib.some(name => /^dom(?:\.|$)/i.test(name))
}

function checkPlace({ compilerOptions }: ShownConfig, config: Config): Finding[] {
	const lib = z.array(z.string()).safeParse(compilerOptions['lib'])
	// Without "lib", TypeScript adds the DOM itself.
	if (config.kind !== 'library' || acceptsLib(config, lib.success ? lib.data : ['DOM'])) {
		return []
	}
	return [
		finding(
			CONFIG,
			`It has the types of the DOM, and this library says that it runs ${config.runsIn === 'server' ? 'on a server' : 'anywhere'}.`,
			'Set "lib" to ["ES2024"]. Or set "runsIn": "browser" in archkit.json.',
		),
	]
}

/** A file that no include pattern matches is only checked when another one happens to import it. */
function checkCoverage({ files }: ShownConfig, sources: readonly string[]): Finding[] {
	const covered = new Set(files.map(file => path.posix.normalize(file)))
	const missed = sources.filter(file => !covered.has(file))
	if (missed.length === 0) {
		return []
	}
	const message = `The type check leaves out ${missed.slice(0, 3).join(', ')}${missed.length > 3 ? ' and more' : ''}.`
	return [
		finding(
			CONFIG,
			message,
			'Put "src" and "scripts" in "include", and leave nothing out with "exclude" or "files".',
		),
	]
}

function finding(file: string, message: string, fix: string): Finding {
	return { rule: 'setup/typescript', file, line: 1, message, fix }
}
