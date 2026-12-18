import { locate } from '../../lib/location.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

const HONO = /^(?:hono(?:\/|$)|@hono\/)/
/** Types of plain data, such as the status codes. */
const DATA = /^hono\/utils\//

/**
 * In a domain, only routes/ knows about requests and answers. Code elsewhere that builds a route also needs its action, and
 * has to be given it as an argument to get around the layers. z comes from @hono/zod-openapi when schemas describe an API.
 */
export function checkHono(parsed: ParsedFile): Finding[] {
	const location = locate(parsed.file)
	if (location.kind === 'outside' || (location.kind === 'domainFolder' && location.folder === 'routes')) {
		return []
	}
	const place = location.kind === 'domainFolder' ? `${location.folder}/` : location.name
	return parsed.program.body.filter(takesHono).map(({ start }) => ({
		rule: 'layers/hono-outside-routes',
		file: parsed.file,
		line: parsed.lineAt(start),
		message: `${place} uses Hono, but only routes/ deals with requests and answers.`,
		fix: "Move it to routes/: beside the route folders when several routes share it, such as routes/forwardRoute.ts, or into the folder of its one route. An action takes plain values and throws a domain's error.",
	}))
}

function takesHono(node: Node): boolean {
	if (node.type !== 'ImportDeclaration' || !HONO.test(node.source.value) || DATA.test(node.source.value)) {
		return false
	}
	return !node.specifiers.every(
		specifier =>
			specifier.type === 'ImportSpecifier' &&
			specifier.imported.type === 'Identifier' &&
			specifier.imported.name === 'z',
	)
}
