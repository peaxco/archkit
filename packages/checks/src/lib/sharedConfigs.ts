import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { z } from 'zod'

import { PACKAGE_ROOT, readOwnJson } from './ownFiles.ts'

/**
 * archkit's settings live in configs/. A project gets them written out in full, so it reads no config from inside
 * archkit, and the setup checks compare its files with them.
 */

export const jsonObject = z.record(z.string(), z.json())
export type JsonObject = z.infer<typeof jsonObject>

/** Where a project keeps the Biome plugins, next to biome.json. */
export const PLUGINS_FOLDER = 'biome-plugins'

export const BIOME_BASE = 'configs/biome.base.json'
export const FALLOW_BASE = 'configs/fallow.base.json'
/** What keeps the domains of a library apart, for one that has some. */
export const LIBRARY_DOMAINS = 'configs/fallow.library-domains.json'

/** Where a setup message sends the reader: the base, or the part of an app that has the setting. */
export const BIOME_SOURCES = 'configs/biome.*.json'
export const FALLOW_SOURCES = 'configs/fallow.*.json'

/**
 * What only some projects need, added to the base: a backend's rules, a frontend's, Drizzle's for a database, and
 * Storybook's for a library that runs in a browser, and Waku's. A project gets the parts of what it has, so a backend's configs say
 * nothing about React or a database it doesn't have.
 */
export type Part = 'backend' | 'frontend' | 'database' | 'library-browser' | 'waku'
const PARTS: readonly Part[] = ['backend', 'frontend', 'database', 'library-browser', 'waku']

/**
 * A Waku app is both, so it gets the settings of both. Not a frontend's for fallow: a server that asks other services has
 * to watch for addresses that a caller chose, and a frontend's config leaves that out.
 */
const WAKU_INCLUDES: Readonly<Record<'biome' | 'fallow', readonly Part[]>> = {
	biome: ['backend', 'frontend'],
	fallow: ['backend'],
}

type Described = { readonly kind: string; readonly database?: boolean; readonly runsIn?: string }

/** The parts of one app or library, as its archkit.json describes it. */
export function partsOf(config: Described): Part[] {
	if (config.kind === 'backend') {
		return config.database === true ? ['backend', 'database'] : ['backend']
	}
	if (config.kind === 'waku') {
		return config.database === true ? ['waku', 'database'] : ['waku']
	}
	if (config.kind === 'library') {
		return config.runsIn === 'browser' ? ['library-browser'] : []
	}
	return config.kind === 'frontend' ? ['frontend'] : []
}

/** Biome's shared settings, with the plugins where the project keeps them. */
export function sharedBiome(parts: readonly Part[] = []): JsonObject {
	const config = withParts('biome', parts)
	const plugins = z.array(z.string()).parse(config['plugins'])
	return { ...config, plugins: plugins.map(plugin => `./${PLUGINS_FOLDER}/${path.posix.basename(plugin)}`) }
}

/** The plugins of these parts by file name, with their text. */
export function sharedPlugins(parts: readonly Part[] = []): ReadonlyMap<string, string> {
	const plugins = z.array(z.string()).parse(withParts('biome', parts)['plugins'])
	return new Map(
		plugins.map(plugin => {
			const name = path.posix.basename(plugin)
			return [name, readFileSync(path.join(PACKAGE_ROOT, 'configs/grit', name), 'utf8')]
		}),
	)
}

export function sharedFallow(parts: readonly Part[] = []): JsonObject {
	return withParts('fallow', parts)
}

/** The project's own biome.json, with what these parts add to archkit's where it lacks that. All else stays. */
export function withBiomeParts(own: JsonObject, parts: readonly Part[]): JsonObject {
	return partsWithFile('biome', parts)
		.map(part => readOwnObject(partFile('biome', part)))
		.reduce(
			(config, part) => (absentFrom(part, config).length === 0 ? config : deepMerge(config, part, 'append')),
			own,
		)
}

/** Always in the same order, so that a project and its check agree. */
function withParts(tool: 'biome' | 'fallow', parts: readonly Part[]): JsonObject {
	return partsWithFile(tool, parts).reduce(
		(config, part) => deepMerge(config, readOwnObject(partFile(tool, part)), 'append'),
		readOwnObject(`configs/${tool}.base.json`),
	)
}

function partsWithFile(tool: 'biome' | 'fallow', parts: readonly Part[]): Part[] {
	const all = new Set(parts.includes('waku') ? [...parts, ...WAKU_INCLUDES[tool]] : parts)
	return PARTS.filter(part => all.has(part) && existsSync(path.join(PACKAGE_ROOT, partFile(tool, part))))
}

/** A part has a file only where it adds something. */
function partFile(tool: 'biome' | 'fallow', part: Part): string {
	return `configs/${tool}.${part}.json`
}

/** A tsconfig in configs/ with what it extends merged in, as TypeScript reads it: compilerOptions key by key. */
export function sharedTsconfig(file: string): JsonObject {
	const config = readOwnObject(file)
	const parent = config['extends']
	const own = jsonObject.parse(config['compilerOptions'] ?? {})
	if (typeof parent !== 'string') {
		return { compilerOptions: own }
	}
	const inherited = jsonObject.parse(
		sharedTsconfig(path.posix.join(path.posix.dirname(file), parent))['compilerOptions'],
	)
	return { compilerOptions: { ...inherited, ...own } }
}

/**
 * Objects are merged key by key, everything else is replaced. With "append", a list gets the new items after its own
 * instead: that is how a part adds to archkit's lists.
 */
export function deepMerge(base: JsonObject, extra: JsonObject, lists: 'replace' | 'append' = 'replace'): JsonObject {
	const merged: JsonObject = { ...base }
	for (const [key, value] of Object.entries(extra)) {
		const before = merged[key]
		if (lists === 'append' && Array.isArray(before) && Array.isArray(value)) {
			merged[key] = [...before, ...value]
			continue
		}
		const object = jsonObject.safeParse(before)
		const added = jsonObject.safeParse(value)
		merged[key] = object.success && added.success ? deepMerge(object.data, added.data, lists) : value
	}
	return merged
}

type Absent = { readonly path: string; readonly value: unknown; readonly kind: 'set' | 'add' }

/**
 * What of expected is not in actual: every key of an object, every item of a list. A list may have more items, an
 * object more keys; whoever calls this checks those.
 */
export function absentFrom(expected: unknown, actual: unknown, at = ''): Absent[] {
	if (Array.isArray(expected)) {
		if (!Array.isArray(actual)) {
			return [{ path: at, value: expected, kind: 'set' }]
		}
		return expected
			.filter(item => !actual.some(one => isDeepStrictEqual(one, item)))
			.map(item => ({ path: at, value: item, kind: 'add' }))
	}
	const object = jsonObject.safeParse(expected)
	if (!object.success) {
		return isDeepStrictEqual(expected, actual) ? [] : [{ path: at, value: expected, kind: 'set' }]
	}
	const own = jsonObject.safeParse(actual)
	if (!own.success) {
		return [{ path: at, value: expected, kind: 'set' }]
	}
	return Object.entries(object.data).flatMap(([key, value]) =>
		absentFrom(value, own.data[key], at === '' ? key : `${at}.${key}`),
	)
}

/** Said after a fix that archkit sync makes by itself. With -T it also works in a workspace, where archkit isn't installed. */
export function orSync(fix: string): string {
	return `${fix} Or let archkit do it for every config: yarn run -T archkit sync`
}

/** One way to say what is missing, for every config. */
export function describeAbsent({ path: at, value, kind }: Absent, source: string): { message: string; fix: string } {
	const text = JSON.stringify(value)
	const shown = text.length > 80 ? `the value in node_modules/@peax/archkit/${source}` : text
	return kind === 'add'
		? { message: `"${at}" lacks an item of archkit's settings.`, fix: orSync(`Add ${shown} to "${at}".`) }
		: { message: `"${at}" is not archkit's setting.`, fix: orSync(`Set "${at}" to ${shown}.`) }
}

/**
 * JSON as Biome formats it: objects open, a list of plain values on one line when it fits in 120 characters.
 */
export function toJsonText(value: unknown): string {
	return `${print(value, 0, 0)}\n`
}

const LINE_WIDTH = 120
const TAB_WIDTH = 4

function print(value: unknown, depth: number, used: number): string {
	const inner = '\t'.repeat(depth + 1)
	const end = '\t'.repeat(depth)
	if (Array.isArray(value)) {
		const flat = `[${value.map(item => JSON.stringify(item)).join(', ')}]`
		const isPlain = value.every(item => typeof item !== 'object' || item === null)
		// The comma after it counts too.
		if (isPlain && used + flat.length + 1 <= LINE_WIDTH) {
			return flat
		}
		const items = value.map(item => `${inner}${print(item, depth + 1, (depth + 1) * TAB_WIDTH)}`)
		return `[\n${items.join(',\n')}\n${end}]`
	}
	const object = jsonObject.safeParse(value)
	if (!object.success) {
		return JSON.stringify(value)
	}
	const entries = Object.entries(object.data)
	if (entries.length === 0) {
		return '{}'
	}
	const lines = entries.map(([key, child]) => {
		const start = `${JSON.stringify(key)}: `
		return `${inner}${start}${print(child, depth + 1, (depth + 1) * TAB_WIDTH + start.length)}`
	})
	return `{\n${lines.join(',\n')}\n${end}}`
}

function readOwnObject(file: string): JsonObject {
	return jsonObject.parse(readOwnJson(file))
}
