import path from 'node:path'

import { ResolverFactory } from 'oxc-resolver'

import { parseFile } from '../../lib/ast.ts'

/**
 * The names that a package exports from one of its entries, or null when no file is found for it. Reads the source of a
 * package of this repository, which may not be built yet, and the types of an installed one.
 */
export function exportsOf(folder: string, entry: string): ReadonlySet<string> | null {
	const resolver = new ResolverFactory({
		extensions: ['.ts', '.tsx', '.d.ts', '.d.mts', '.js', '.mjs'],
		extensionAlias: { '.js': ['.ts', '.tsx', '.d.ts', '.js'], '.mjs': ['.mts', '.d.mts', '.mjs'] },
		conditionNames: ['source', 'types', 'node', 'import'],
	})
	const start = resolver.sync(folder, entry).path
	if (start === undefined) {
		return null
	}
	const names = new Set<string>()
	const seen = new Set<string>()
	const read = (file: string) => {
		if (seen.has(file)) {
			return
		}
		seen.add(file)
		const { exports, exportsAll } = parseFile(path.dirname(file), path.basename(file))
		for (const { name } of exports) {
			names.add(name)
		}
		for (const { from } of exportsAll) {
			const next = resolver.sync(path.dirname(file), from).path
			if (next !== undefined) {
				read(next)
			}
		}
	}
	read(start)
	return names
}
