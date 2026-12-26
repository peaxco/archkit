import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { z } from 'zod'

import { BIOME_OWN_SETTINGS } from '../checks/setup/biomeConfig.ts'
import { FALLOW_OWN_SETTINGS } from '../checks/setup/fallowConfig.ts'
import { acceptsLib } from '../checks/setup/typescript.ts'
import { hasConfig, loadConfig } from '../lib/config.ts'
import { isSameText } from '../lib/lines.ts'
import { readOwnJson } from '../lib/ownFiles.ts'
import { parseJson, parseJsonc } from '../lib/parseJson.ts'
import { run } from '../lib/run.ts'
import { jsonObject, toJsonText } from '../lib/sharedConfigs.ts'
import { notReachable } from '../utils/notReachable.ts'
import type { JsonObject } from '../lib/sharedConfigs.ts'

import { isLower } from './isLower.ts'
import { restore } from './restore.ts'

/**
 * How sync treats a file that init writes:
 * - archkits: a copy of archkit's file that the project has no reason to change. Replaced.
 * - merged: a config the project may add to. archkit's settings are put back, the project's own stay.
 * - lines: an ignore file. archkit's lines that are missing are added.
 * - projects: a file that teams change, such as a hook. Written when it is missing, else only compared.
 * - packages: package.json. Versions lower than the ones archkit was tested with are raised, in one workspace only the tools'.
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

/** A whole repository, or one library or Waku app of a monorepo. */
export type Scope = 'repository' | 'workspace'

type SyncOptions = FileOptions & { readonly scope: Scope }

/** Brings one file of the project to what init writes now, as far as archkit owns it. */
export function syncFile(root: string, file: string, expected: string, options: SyncOptions): Outcome {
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
	const wanted = path.posix.basename(file) === 'tsconfig.json' ? withOwnChoices(full, actual, expected) : expected
	if (treatment === 'merged' && parseJson(actual) === null) {
		return commented(root, file, actual, wanted)
	}
	const next = updated(treatment, file, actual, wanted, options)
	if (next === null) {
		return { kind: 'unreadable' }
	}
	if (!isSameText(next, actual)) {
		return write(full, next, options, { kind: 'updated', needsInstall: treatment === 'packages' })
	}
	return treatment === 'projects' && !isSameText(actual, expected)
		? { kind: 'differs', diff: diffOf(root, file, actual, expected) }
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
	{ overwrite, scope }: SyncOptions,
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
			return withVersions(actual, expected, scope === 'workspace' ? isTool : () => true)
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
function commented(root: string, file: string, actual: string, expected: string): Outcome {
	const own = jsonObject.safeParse(parseJsonc(actual))
	if (!own.success) {
		return { kind: 'unreadable' }
	}
	const plain = toJsonText(own.data)
	const merged = mergeJson(file, plain, expected)
	return merged === null || merged === plain
		? { kind: 'same' }
		: { kind: 'commented', diff: diffOf(root, file, plain, merged) }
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

/** How imports are resolved. They only work as a pair, so a project that sets one of them has chosen both. */
const MODULE_SETTINGS = ['module', 'moduleResolution'] as const

/**
 * archkit's tsconfig without the settings that are the project's to choose, when it has its own:
 * - How modules are found. What is right depends on what builds the app, and layers/untyped-package tells a project to
 *   change it.
 * - The "lib" of a library, as far as setup accepts it. Code that uses the library may run where less is there.
 */
function withOwnChoices(file: string, actual: string, expected: string): string {
	const archkits = jsonObject.parse(JSON.parse(expected))
	const wanted = jsonObject.safeParse(archkits['compilerOptions'])
	const own = jsonObject.safeParse(parseJsonc(actual))
	const chosen = jsonObject.safeParse(own.data?.['compilerOptions'])
	if (!wanted.success || !chosen.success) {
		return expected
	}
	const kept = [
		...(MODULE_SETTINGS.some(name => name in chosen.data) ? MODULE_SETTINGS : []),
		...(isLibraryLib(path.dirname(file), chosen.data['lib']) ? ['lib'] : []),
	]
	const compilerOptions = Object.fromEntries(Object.entries(wanted.data).filter(([name]) => !kept.includes(name)))
	return toJsonText({ ...archkits, compilerOptions })
}

function isLibraryLib(folder: string, own: unknown): boolean {
	const lib = z.array(z.string()).safeParse(own)
	const config = hasConfig(folder) ? loadConfig(folder) : null
	return lib.success && config?.kind === 'library' && acceptsLib(config, lib.data)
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

const TOOLS: ReadonlySet<string> = new Set(['fallow', 'typescript', 'vite', 'vitest'])

/**
 * What archkit's checks run everywhere. Anything else has to stay at the version that the rest of the monorepo has. With a
 * zod of its own, a library can't use another package's schemas, and with a React of its own, an app can't use another
 * package's components. vitest wants its own packages at exactly its version.
 */
function isTool(name: string, field: string): boolean {
	return field === 'devDependencies' && (TOOLS.has(name) || name.startsWith('@vitest/'))
}

/** In no other kind, so versions.json lacks them. Waku and the packages of React refuse to work with other versions. */
const WAKU_PACKAGES: ReadonlySet<string> = new Set(['waku', 'react-server-dom-webpack', '@cloudflare/vite-plugin'])

/** Raises a dependency that archkit tested with a newer version. A newer one of the project's own stays. */
function withVersions(
	actual: string,
	expected: string,
	isOurs: (name: string, field: string) => boolean,
): string | null {
	const own = jsonObject.safeParse(parseJson(actual))
	const manifest = manifestSchema.safeParse(own.data)
	if (!own.success || !manifest.success) {
		return null
	}
	const everywhere = versionsSchema.parse(readOwnJson('templates/versions.json'))
	const here = manifestSchema.parse(JSON.parse(expected))
	// Waku works with an older hono than a backend, so what init gives this kind of project counts first.
	const tested = { ...here.dependencies, ...here.devDependencies }
	const raise = (dependencies: Readonly<Record<string, string>>, field: string) =>
		Object.fromEntries(
			Object.entries(dependencies).map(([name, range]) => {
				const isTested = name in everywhere || WAKU_PACKAGES.has(name)
				const wanted = isTested ? (tested[name] ?? everywhere[name]) : undefined
				return [name, wanted !== undefined && isOurs(name, field) && isLower(range, wanted) ? wanted : range]
			}),
		)
	const { dependencies, devDependencies } = manifest.data
	// From the file as it is: zod puts the keys that it knows first.
	const next = {
		...own.data,
		...(dependencies === undefined ? {} : { dependencies: raise(dependencies, 'dependencies') }),
		...(devDependencies === undefined ? {} : { devDependencies: raise(devDependencies, 'devDependencies') }),
	}
	if (isDeepStrictEqual(next, own.data)) {
		return actual
	}
	return `${JSON.stringify(next, null, /\n\t/.test(actual) ? '\t' : 2)}\n`
}

/** A unified diff, from the project's file to archkit's. */
function diffOf(root: string, file: string, actual: string, expected: string): string {
	const folder = mkdtempSync(path.join(tmpdir(), 'archkit-sync-'))
	try {
		const mine = path.join(folder, 'mine')
		const theirs = path.join(folder, 'archkit')
		writeFileSync(mine, actual)
		writeFileSync(theirs, expected)
		const result = run(root, 'diff', ['-u', '--label', file, '--label', `${file} (archkit)`, mine, theirs])
		return result.status === 'finished' ? result.stdout.trimEnd() : ''
	} finally {
		rmSync(folder, { recursive: true, force: true })
	}
}
