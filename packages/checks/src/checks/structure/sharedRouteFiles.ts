import path from 'node:path'

import { parseFile } from '../../lib/ast.ts'
import { locate } from '../../lib/location.ts'
import { isTestFile } from '../../lib/project.ts'

/**
 * Files beside the route folders that two or more routes import, such as a createForwardRoute.ts. A route that
 * routes/index.ts mounts is not one of them: it needs a folder with tests. Nor is code of one route, which goes into that
 * route's folder.
 */
export function sharedRouteFiles(root: string, files: readonly string[]): ReadonlySet<string> {
	const inRoutes = files.filter(file => /\.tsx?$/.test(file) && !isTestFile(file) && placeOf(file) !== null)
	const loose = new Set(inRoutes.filter(file => placeOf(file) === 'loose'))
	if (loose.size === 0) {
		return loose
	}
	/** Who imports a file: each route once, however many files it has. */
	const users = new Map<string, Map<string, Place>>()
	for (const file of inRoutes) {
		for (const { specifier } of parseFile(root, file).imports) {
			const target = targetOf(file, specifier)
			const place = placeOf(file) ?? 'unit'
			const user = place === 'unit' ? file.split('/').slice(0, 5).join('/') : file
			users.set(target, (users.get(target) ?? new Map()).set(user, place))
		}
	}
	return new Set([...loose].filter(file => isSharedBy([...(users.get(file)?.values() ?? [])])))
}

type Place = 'index' | 'loose' | 'unit'

function placeOf(file: string): Place | null {
	const location = locate(file)
	if (location.kind !== 'domainFolder' || location.folder !== 'routes') {
		return null
	}
	if (location.rest.length > 1) {
		return 'unit'
	}
	return location.rest[0] === 'index.ts' ? 'index' : 'loose'
}

/** Code that another shared file needs is shared as well. */
function isSharedBy(users: readonly Place[]): boolean {
	return !users.includes('index') && (users.includes('loose') || users.length > 1)
}

function targetOf(file: string, specifier: string): string {
	return specifier.startsWith('@/')
		? path.posix.join('src', specifier.slice(2))
		: path.posix.join(path.posix.dirname(file), specifier)
}
