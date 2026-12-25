import { readFileSync } from 'node:fs'
import path from 'node:path'

import { parseSync } from 'oxc-parser'
import type { Node, Program } from 'oxc-parser'

import { lineIndex } from './lines.ts'
import { keepUntilShared } from './sharedWork.ts'

export type { Node }

export type ImportedModule = {
	readonly specifier: string
	readonly kind: 'type' | 'value'
	/** The values it takes, by their names in the module. A type isn't one. */
	readonly names: readonly string[]
	/** The offset of the import, or of the call of import(). */
	readonly start: number
	readonly line: number
}

/** Instead of names: import * and import() take the whole module, and export * all but its default export. */
export const EVERYTHING = '*'
export const ALL_BUT_DEFAULT = '* without default'

/** A name the file exports. Default exports are left out: Biome refuses them. */
export type ExportedName = {
	readonly name: string
	readonly kind: 'type' | 'value'
	/** Its name inside the file, or null when the file passes it on from another module. */
	readonly local: string | null
	/** The module it comes from, when the file passes it on. */
	readonly from: string | null
	readonly line: number
}

type Comment = { readonly text: string; readonly line: number; readonly start: number; readonly end: number }

export type ParsedFile = {
	readonly file: string
	readonly program: Program
	readonly source: string
	readonly imports: readonly ImportedModule[]
	readonly exports: readonly ExportedName[]
	/** export * from: the module, for values that nobody named. export type * is left out. */
	readonly exportsAll: readonly { readonly from: string; readonly line: number }[]
	/** Lines of import() calls whose path is built while the code runs, so no rule can say what they import. */
	readonly computedImports: readonly number[]
	/** Without the slashes and stars around them. */
	readonly comments: readonly Comment[]
	readonly lineAt: (offset: number) => number
}

/** Files parsed during sharedWork. */
const parses = new Map<string, ParsedFile>()

export function parseFile(root: string, file: string): ParsedFile {
	const key = path.join(root, file)
	const known = parses.get(key)
	if (known !== undefined) {
		return known
	}
	const parsed = parseSource(file, readFileSync(key, 'utf8'))
	if (parses.size > 0 || keepUntilShared(() => parses.clear())) {
		parses.set(key, parsed)
	}
	return parsed
}

type Module = ReturnType<typeof parseSync>['module']

function parseSource(file: string, source: string): ParsedFile {
	const { program, module, comments } = parseSync(file, source)
	const lineAt = lineIndex(source)
	const dynamic = dynamicImports(module, source)
	const imports = [...staticImports(module), ...reExports(module), ...dynamic.known].map(imported => ({
		...imported,
		line: lineAt(imported.start),
	}))
	return {
		file,
		program,
		source,
		imports,
		exports: exportedNames(module, lineAt),
		exportsAll: allExported(module, lineAt),
		computedImports: dynamic.computed.map(lineAt),
		comments: comments.map(({ value, start, end }) => ({ text: value, line: lineAt(start), start, end })),
		lineAt,
	}
}

type Located = Omit<ImportedModule, 'line'>

function staticImports(module: Module): Located[] {
	return module.staticImports.map(({ moduleRequest, entries, start }) => {
		const isType = entries.length > 0 && entries.every(entry => entry.isType)
		return { specifier: moduleRequest.value, kind: isType ? 'type' : 'value', names: valueNames(entries), start }
	})
}

function reExports(module: Module): Located[] {
	return module.staticExports.flatMap(({ entries, start }) => {
		const from = entries.find(entry => entry.moduleRequest !== null)?.moduleRequest
		if (from === undefined || from === null) {
			return []
		}
		const isType = entries.every(entry => entry.isType)
		return [{ specifier: from.value, kind: isType ? 'type' : 'value', names: valueNames(entries), start }]
	})
}

type Entry = Pick<Module['staticImports'][number]['entries'][number], 'isType'> & {
	readonly importName: { readonly kind: string; readonly name: string | null }
}

function valueNames(entries: readonly Entry[]): string[] {
	return entries
		.filter(({ isType }) => !isType)
		.map(({ importName: { kind, name } }) => name ?? UNNAMED[kind] ?? EVERYTHING)
}

/** What an import without a name takes, by the parser's word for it. */
const UNNAMED: Readonly<Record<string, string>> = { Default: 'default', AllButDefault: ALL_BUT_DEFAULT }

function exportedNames(module: Module, lineAt: (offset: number) => number): ExportedName[] {
	return module.staticExports.flatMap(({ entries }) =>
		entries.flatMap(({ exportName, localName, moduleRequest, isType, start }) => {
			if (exportName.kind !== 'Name' || exportName.name === null) {
				return []
			}
			return [
				{
					name: exportName.name,
					kind: isType ? 'type' : 'value',
					local: localName.name,
					from: moduleRequest?.value ?? null,
					line: lineAt(exportName.start ?? start),
				},
			]
		}),
	)
}

function allExported(module: Module, lineAt: (offset: number) => number): ParsedFile['exportsAll'] {
	return module.staticExports.flatMap(({ entries }) =>
		entries.flatMap(({ exportName, moduleRequest, isType, start }) =>
			exportName.kind === 'None' && moduleRequest !== null && !isType
				? [{ from: moduleRequest.value, line: lineAt(start) }]
				: [],
		),
	)
}

/** A quoted path, or one in backquotes without anything put into it. */
const FIXED_PATH = /^(?:'([^'\\]*)'|"([^"\\]*)"|`([^`\\$]*)`)$/

/** import() of a path written out is checked like any import. One built while the code runs can't be. */
function dynamicImports(module: Module, source: string): { known: Located[]; computed: number[] } {
	const known: Located[] = []
	const computed: number[] = []
	for (const { start, moduleRequest } of module.dynamicImports) {
		const match = FIXED_PATH.exec(source.slice(moduleRequest.start, moduleRequest.end).trim())
		const specifier = match?.[1] ?? match?.[2] ?? match?.[3]
		if (specifier === undefined) {
			computed.push(start)
		} else {
			known.push({ specifier, kind: 'value', names: [EVERYTHING], start })
		}
	}
	return { known, computed }
}

/** Calls visit for every node under root, parents first. Goes into a node only when enters allows it. */
export function walk(root: Node, visit: (node: Node) => void, enters: (node: Node) => boolean = () => true): void {
	visit(root)
	if (!enters(root)) {
		return
	}
	for (const value of Object.values(root)) {
		for (const child of Array.isArray(value) ? value : [value]) {
			if (isNode(child)) {
				walk(child, visit, enters)
			}
		}
	}
}

function isNode(value: unknown): value is Node {
	return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string'
}

const AROUND_VALUE: ReadonlySet<string> = new Set([
	'ParenthesizedExpression',
	'TSAsExpression',
	'TSSatisfiesExpression',
])

/** The value in front of "as const" and "satisfies", and inside parentheses. */
export function withoutType(node: Node): Node {
	return AROUND_VALUE.has(node.type) && 'expression' in node && isNode(node.expression)
		? withoutType(node.expression)
		: node
}
