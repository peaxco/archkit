import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Node, Program } from 'oxc-parser'
import { parseSync } from 'oxc-parser'

export type { Node }

export type ImportedModule = {
	readonly specifier: string
	readonly kind: 'type' | 'value'
	readonly line: number
}

export type ParsedFile = {
	readonly file: string
	readonly program: Program
	readonly source: string
	readonly imports: readonly ImportedModule[]
	/** Without the slashes and stars around them. */
	readonly comments: readonly { readonly text: string; readonly line: number }[]
	readonly lineAt: (offset: number) => number
}

export function parseFile(root: string, file: string): ParsedFile {
	return parseSource(file, readFileSync(path.join(root, file), 'utf8'))
}

type Module = ReturnType<typeof parseSync>['module']

function parseSource(file: string, source: string): ParsedFile {
	const { program, module, comments } = parseSync(file, source)
	const lineAt = (offset: number) => source.slice(0, offset).split('\n').length
	const imports = [...staticImports(module), ...reExports(module), ...dynamicImports(module, source)].map(
		({ start, ...imported }) => ({ ...imported, line: lineAt(start) }),
	)
	return {
		file,
		program,
		source,
		imports,
		comments: comments.map(({ value, start }) => ({ text: value, line: lineAt(start) })),
		lineAt,
	}
}

type Located = Omit<ImportedModule, 'line'> & { readonly start: number }

function staticImports(module: Module): Located[] {
	return module.staticImports.map(({ moduleRequest, entries, start }) => {
		const isType = entries.length > 0 && entries.every(entry => entry.isType)
		return { specifier: moduleRequest.value, kind: isType ? 'type' : 'value', start }
	})
}

function reExports(module: Module): Located[] {
	return module.staticExports.flatMap(({ entries, start }) => {
		const from = entries.find(entry => entry.moduleRequest !== null)?.moduleRequest
		if (from === undefined || from === null) return []
		return [{ specifier: from.value, kind: entries.every(entry => entry.isType) ? 'type' : 'value', start }]
	})
}

function dynamicImports(module: Module, source: string): Located[] {
	return module.dynamicImports.flatMap(({ start, end }) => {
		const specifier = /['"]([^'"]+)['"]/.exec(source.slice(start, end))?.[1]
		return specifier === undefined ? [] : [{ specifier, kind: 'value', start }]
	})
}

/** Calls visit for every node under root, parents first. Goes into a node only when enters allows it. */
export function walk(root: Node, visit: (node: Node) => void, enters: (node: Node) => boolean = () => true): void {
	visit(root)
	if (!enters(root)) return
	for (const value of Object.values(root)) {
		for (const child of Array.isArray(value) ? value : [value]) if (isNode(child)) walk(child, visit, enters)
	}
}

function isNode(value: unknown): value is Node {
	return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string'
}
