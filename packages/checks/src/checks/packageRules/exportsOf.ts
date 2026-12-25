import path from 'node:path'

import { ResolverFactory } from 'oxc-resolver'

import { parseFile } from '../../lib/ast.ts'
import type { ParsedFile } from '../../lib/ast.ts'

type Exports =
	| { readonly status: 'read'; readonly names: ReadonlySet<string> }
	/** No file is found for the entry. */
	| { readonly status: 'missing' }
	/** CommonJS, which decides what it exports while it runs. */
	| { readonly status: 'unknown' }

/**
 * What a package exports from one of its entries. Reads the source of a package of this repository, which may not be built
 * yet, and the types of an installed one.
 */
export function exportsOf(folder: string, entry: string): Exports {
	const resolver = createEntryResolver()
	const start = resolver.entry(folder, entry)
	if (start === null) {
		return { status: 'missing' }
	}
	const names = new Set<string>()
	const files = new Set([start])
	// A file added on the way is visited as well.
	for (const file of files) {
		const parsed = parseFile(path.dirname(file), path.basename(file))
		if (isCommonJs(parsed)) {
			return { status: 'unknown' }
		}
		for (const { name } of parsed.exports) {
			names.add(name)
		}
		for (const { from } of parsed.exportsAll) {
			const next = resolver.from(file, from)
			if (next !== null) {
				files.add(next)
			}
		}
	}
	return { status: 'read', names }
}

/** module.exports and exports.x, or export = in types, and no export of a module. */
function isCommonJs({ program, source }: ParsedFile): boolean {
	const types = new Set<string>(program.body.map(({ type }) => type))
	const isModule = ['ExportNamedDeclaration', 'ExportDefaultDeclaration', 'ExportAllDeclaration'].some(type =>
		types.has(type),
	)
	return !isModule && (types.has('TSExportAssignment') || /\bexports\b/.test(source))
}

const OPTIONS = {
	extensions: ['.ts', '.tsx', '.d.ts', '.d.mts', '.d.cts', '.js', '.mjs', '.cjs'],
	extensionAlias: {
		'.js': ['.ts', '.tsx', '.d.ts', '.js'],
		'.mjs': ['.mts', '.d.mts', '.mjs'],
		'.cjs': ['.cts', '.d.cts', '.cjs'],
	},
}

/** The conditions beside "source", which may be at the top of an entry or inside "import". */
const BESIDE_SOURCE = [[], ['node', 'import']]

function createEntryResolver() {
	const plain = new ResolverFactory({ ...OPTIONS, conditionNames: ['types', 'node', 'import'] })
	const withPaths = new ResolverFactory({
		...OPTIONS,
		conditionNames: ['types', 'node', 'import'],
		tsconfig: 'auto',
	})
	const sources = BESIDE_SOURCE.map(conditions => ({
		without: new ResolverFactory({ ...OPTIONS, conditionNames: conditions }),
		with: new ResolverFactory({ ...OPTIONS, conditionNames: ['source', ...conditions] }),
	}))
	/**
	 * The conditions of a package count in the order it wrote them, so asking for all at once could find a build from last
	 * week. A published package may name a source that it doesn't ship.
	 */
	const entry = (folder: string, specifier: string): string | null => {
		for (const one of sources) {
			const found = one.with.sync(folder, specifier).path
			if (found !== undefined && found !== one.without.sync(folder, specifier).path) {
				return found
			}
		}
		return plain.sync(folder, specifier).path ?? null
	}
	/** Paths of a tsconfig come last: an installed package may ship one that can't be read. */
	const from = (file: string, specifier: string): string | null =>
		entry(path.dirname(file), specifier) ?? withPaths.resolveFileSync(file, specifier).path ?? null
	return { entry, from }
}
