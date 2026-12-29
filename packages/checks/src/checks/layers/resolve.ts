import { realpathSync } from 'node:fs'
import path from 'node:path'

import { ResolverFactory } from 'oxc-resolver'

/** The imported file on disk, or null for an installed package. */
type Find = (file: string, specifier: string) => string | null

/** What tells a bundler how to load the file, as in `./fonts.css?url`. The resolver keeps it on the path. */
const QUERY = /\?.*$/

/** A package of the same monorepo is a link, and counts as the folder behind it. */
export function createFinder(root: string): Find {
	const resolver = new ResolverFactory({
		extensions: ['.ts', '.tsx', '.js', '.json'],
		extensionAlias: { '.js': ['.ts', '.tsx', '.js'] },
		conditionNames: ['node', 'import'],
		tsconfig: 'auto',
	})
	return (file, specifier) => {
		const { path: found } = resolver.resolveFileSync(path.join(root, file), specifier)
		return found === undefined || found.includes('/node_modules/') ? null : found.replace(QUERY, '')
	}
}

/** Returns the imported file relative to the root, or null for packages and anything outside the project. */
type Resolve = (file: string, specifier: string) => string | null

export function createResolver(root: string): Resolve {
	// The resolver returns real paths, so a symlinked root would put every file outside the project.
	const realRoot = realpathSync(root)
	const find = createFinder(realRoot)
	return (file, specifier) => {
		const found = find(file, specifier)
		if (found === null) {
			return null
		}
		const relative = path.relative(realRoot, found).split(path.sep).join('/')
		return relative.startsWith('..') ? null : relative
	}
}
