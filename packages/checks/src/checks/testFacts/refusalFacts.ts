import type { ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'
import { locate } from '../../lib/location.ts'
import { isTestFile } from '../../lib/project.ts'

const REFUSAL = /\bFORBIDDEN\b|\b403\b/

/** Actions for which no test that reaches them mentions a refusal. A hint: it can't see who the test's actor is. */
export function refusalFacts(
	files: readonly ParsedFile[],
	resolve: (from: string, specifier: string) => string | null,
): Finding[] {
	const importsOf = new Map(
		files.map(({ file, imports }) => [file, imports.flatMap(({ specifier }) => resolve(file, specifier) ?? [])]),
	)
	const refusing = files.filter(({ file, source }) => isTestFile(file) && REFUSAL.test(source))
	const reached = new Set(
		refusing.flatMap(({ file, source }) => [
			...reachable(file, importsOf),
			...routeOf(file, source).flatMap(route => reachable(route, importsOf)),
		]),
	)
	return files.filter(({ file }) => isAction(file) && !reached.has(file)).map(({ file }) => missing(file))
}

/** What a test imports, also through an index.ts. */
function reachable(start: string, importsOf: ReadonlyMap<string, readonly string[]>): string[] {
	return (importsOf.get(start) ?? []).flatMap(file =>
		file.endsWith('/actions/index.ts') ? [file, ...(importsOf.get(file) ?? [])] : [file],
	)
}

/** A route's test calls it through HTTP, so nothing is imported. It sits inside the route's folder. */
function routeOf(file: string, source: string): string[] {
	const location = locate(file)
	if (location.kind !== 'domainFolder' || location.folder !== 'routes' || !source.includes('createTestApp')) return []
	return [`src/domains/${location.domain}/routes/${location.rest[0]}/index.ts`]
}

function isAction(file: string): boolean {
	const location = locate(file)
	const isInActions = location.kind === 'domainFolder' && location.folder === 'actions'
	return isInActions && location.rest.length === 1 && location.rest[0] !== 'index.ts'
}

function missing(file: string): Finding {
	return {
		rule: 'tests/no-refusal',
		file,
		line: 1,
		message: 'No test shows that somebody who may not do this is refused.',
		fix: 'Call it as an actor who may not, and expect FORBIDDEN.',
	}
}
