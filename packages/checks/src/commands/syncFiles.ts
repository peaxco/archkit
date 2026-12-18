import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { z } from 'zod'

import { BIOME_OWN_SETTINGS } from '../checks/setup/biomeConfig.ts'
import { FALLOW_OWN_SETTINGS } from '../checks/setup/fallowConfig.ts'
import { isSameText } from '../lib/lines.ts'
import { readOwnJson } from '../lib/ownFiles.ts'
import { parseJson, parseJsonc } from '../lib/parseJson.ts'
import { run } from '../lib/run.ts'
import { toJsonText } from '../lib/sharedConfigs.ts'
import { notReachable } from '../utils/notReachable.ts'

const json = z.json()
type Json = z.infer<typeof json>
const jsonObject = z.record(z.string(), json)
type JsonObject = z.infer<typeof jsonObject>

/**
 * How sync treats a file that init writes:
 * - archkits: a copy of archkit's file that the project has no reason to change. Replaced.
 * - merged: a config the project may add to. archkit's settings are put back, the project's own stay.
 * - lines: an ignore file. archkit's lines that are missing are added.
 * - projects: a file that teams change, such as a hook. Written when it is missing, else only compared.
 * - packages: package.json. Versions lower than the ones archkit was tested with are raised.
 */
type Treatment = 'archkits' | 'merged' | 'lines' | 'projects' | 'packages'

const ARCHKITS = new Set(['.prettierrc.json', 'commitlint.config.mjs', '.editorconfig'])
const MERGED = new Set(['biome.json', '.fallowrc.json', 'tsconfig.json'])
const LINES = new Set(['.gitignore', '.prettierignore'])

/** Top-level settings that must be archkit's exactly. The project may add to the others; setup checks the same way. */
const EXACT: Readonly<Record<string, (key: string) => boolean>> = {
	'biome.json': key => !BIOME_OWN_SETTINGS.has(key),
	'.fallowrc.json': key => !FALLOW_OWN_SETTINGS.has(key),
}

/** What sync did with one file, or would do with --check. */
export type Outcome =
	| { readonly kind: 'same' | 'added' | 'unreadable' }
	| { readonly kind: 'updated'; readonly needsInstall: boolean }
	| { readonly kind: 'differs'; readonly diff: string }
	/** A config with comments, which a rewrite would lose. It lacks archkit's settings; the diff shows them. */
	| { readonly kind: 'commented'; readonly diff: string }

export type FileOptions = {
	/** Only say what would change. */
	readonly check: boolean
	/** Also replace hooks and the workflow, which a team may have changed. */
	readonly overwrite: boolean
}

/** Brings one file of the project to what init writes now, as far as archkit owns it. */
export function syncFile(root: string, file: string, expected: string, options: FileOptions): Outcome {
	const treatment = treatmentOf(file)
	const full = path.join(root, file)
	if (treatment === null) {
		return { kind: 'same' }
	}
	if (!existsSync(full)) {
		// A package.json that is missing is not archkit's to write: it holds the project's own packages.
		return treatment === 'packages' ? { kind: 'same' } : write(full, expected, options, { kind: 'added' })
	}
	const actual = readFileSync(full, 'utf8')
	if (treatment === 'merged' && parseJson(actual) === null) {
		return commented(file, actual, expected)
	}
	const next = updated(treatment, file, actual, expected, options.overwrite)
	if (next === null) {
		return { kind: 'unreadable' }
	}
	if (!isSameText(next, actual)) {
		return write(full, next, options, { kind: 'updated', needsInstall: treatment === 'packages' })
	}
	return treatment === 'projects' && !isSameText(actual, expected)
		? { kind: 'differs', diff: diffOf(file, actual, expected) }
		: { kind: 'same' }
}

function treatmentOf(file: string): Treatment | null {
	const name = path.posix.basename(file)
	if (file.includes('biome-plugins/') || ARCHKITS.has(name)) {
		return 'archkits'
	}
	if (MERGED.has(name)) {
		return 'merged'
	}
	if (LINES.has(name)) {
		return 'lines'
	}
	if (file.startsWith('.husky/') || file === '.github/workflows/verify.yml') {
		return 'projects'
	}
	return name === 'package.json' ? 'packages' : null
}

/** The file's new text, the same text when nothing changes, or null when it can't be read. */
function updated(
	treatment: Treatment,
	file: string,
	actual: string,
	expected: string,
	overwrite: boolean,
): string | null {
	switch (treatment) {
		case 'archkits':
			return expected
		case 'merged':
			return mergeJson(file, actual, expected)
		case 'lines':
			return withLines(actual, expected)
		case 'projects':
			return overwrite ? expected : actual
		case 'packages':
			return withVersions(actual)
		default:
			return notReachable(treatment)
	}
}

function write(file: string, text: string, { check }: FileOptions, outcome: Outcome): Outcome {
	if (!check) {
		mkdirSync(path.dirname(file), { recursive: true })
		writeFileSync(file, text)
	}
	return outcome
}

/**
 * A config with comments is not rewritten: the comments would be lost, and they often say why a setting is there. What
 * archkit's settings would change is shown instead, for a person to make by hand.
 */
function commented(file: string, actual: string, expected: string): Outcome {
	const own = jsonObject.safeParse(parseJsonc(actual))
	if (!own.success) {
		return { kind: 'unreadable' }
	}
	const plain = toJsonText(own.data)
	const merged = mergeJson(file, plain, expected)
	return merged === null || merged === plain
		? { kind: 'same' }
		: { kind: 'commented', diff: diffOf(file, plain, merged) }
}

function mergeJson(file: string, actual: string, expected: string): string | null {
	const own = jsonObject.safeParse(parseJson(actual))
	if (!own.success) {
		return null
	}
	const isExact = EXACT[path.posix.basename(file)] ?? (() => false)
	const merged: JsonObject = { ...own.data }
	for (const [key, value] of Object.entries(jsonObject.parse(JSON.parse(expected)))) {
		merged[key] = isExact(key) ? value : restore(value, own.data[key])
	}
	return isDeepStrictEqual(merged, own.data) ? actual : toJsonText(merged)
}

/**
 * archkit's settings put back into the project's: its values where they differ, its list items where they are missing.
 * Keys and items the project added stay. This is what setup checks, so a config after sync passes it.
 */
export function restore(expected: Json, actual: Json | undefined): Json {
	if (Array.isArray(expected)) {
		if (!Array.isArray(actual)) {
			return expected
		}
		const isComplete = expected.every(item => actual.some(one => isDeepStrictEqual(one, item)))
		const added = actual.filter(one => !expected.some(item => isDeepStrictEqual(one, item)))
		return isComplete ? actual : [...expected, ...added]
	}
	const archkits = jsonObject.safeParse(expected)
	const own = jsonObject.safeParse(actual)
	if (!archkits.success || !own.success) {
		return expected
	}
	const merged: JsonObject = { ...own.data }
	for (const [key, value] of Object.entries(archkits.data)) {
		merged[key] = restore(value, own.data[key])
	}
	return merged
}

/** Lines of archkit's ignore file that the project's lacks, added at its end. Comments are left out. */
function withLines(actual: string, expected: string): string {
	const have = new Set(actual.split('\n').map(line => line.trim()))
	const missing = expected
		.split('\n')
		.map(line => line.trim())
		.filter(line => line !== '' && !line.startsWith('#') && !have.has(line))
	if (missing.length === 0) {
		return actual
	}
	const start = actual.endsWith('\n') || actual === '' ? actual : `${actual}\n`
	return `${start}# Added by archkit sync\n${missing.join('\n')}\n`
}

const versionsSchema = z.record(z.string(), z.string())
const manifestSchema = z.looseObject({
	dependencies: versionsSchema.optional(),
	devDependencies: versionsSchema.optional(),
})

/** Raises a dependency that archkit tested with a newer version. A newer one of the project's own stays. */
function withVersions(actual: string): string | null {
	const manifest = manifestSchema.safeParse(parseJson(actual))
	if (!manifest.success) {
		return null
	}
	const tested = versionsSchema.parse(readOwnJson('templates/versions.json'))
	const raise = (dependencies: Readonly<Record<string, string>>) =>
		Object.fromEntries(
			Object.entries(dependencies).map(([name, range]) => {
				const wanted = tested[name]
				return [name, wanted !== undefined && isLower(range, wanted) ? wanted : range]
			}),
		)
	const { dependencies, devDependencies } = manifest.data
	const next = {
		...manifest.data,
		...(dependencies === undefined ? {} : { dependencies: raise(dependencies) }),
		...(devDependencies === undefined ? {} : { devDependencies: raise(devDependencies) }),
	}
	if (isDeepStrictEqual(next, manifest.data)) {
		return actual
	}
	return `${JSON.stringify(next, null, /\n\t/.test(actual) ? '\t' : 2)}\n`
}

/** Compares the lowest version two ranges such as ^1.2.3 allow. Anything else, such as workspace:^, is left alone. */
export function isLower(range: string, than: string): boolean {
	const a = versionOf(range)
	const b = versionOf(than)
	if (a === null || b === null) {
		return false
	}
	const index = a.findIndex((part, at) => part !== b[at])
	return index !== -1 && (a[index] ?? 0) < (b[index] ?? 0)
}

function versionOf(range: string): number[] | null {
	const match = /^[\^~]?(\d+)\.(\d+)\.(\d+)$/.exec(range.trim())
	return match === null ? null : match.slice(1).map(Number)
}

/** A unified diff, from the project's file to archkit's. */
function diffOf(file: string, actual: string, expected: string): string {
	const folder = mkdtempSync(path.join(tmpdir(), 'archkit-sync-'))
	try {
		const mine = path.join(folder, 'mine')
		const theirs = path.join(folder, 'archkit')
		writeFileSync(mine, actual)
		writeFileSync(theirs, expected)
		const result = run(folder, 'diff', ['-u', '--label', file, '--label', `${file} (archkit)`, mine, theirs])
		return result.status === 'finished' ? result.stdout.trimEnd() : ''
	} finally {
		rmSync(folder, { recursive: true, force: true })
	}
}
