import { parseFile, walk } from './ast.ts'
import type { Node, ParsedFile } from './ast.ts'

type DefinedError = { readonly code: string; readonly status: number | null }

/** What each defineErrors({ USER_NOT_FOUND: 404 }) of the file lists. Codes from another package are not seen here. */
export function definedErrors({ program }: ParsedFile): DefinedError[][] {
	const found: DefinedError[][] = []
	walk(program, node => {
		if (
			node.type === 'CallExpression' &&
			node.callee.type === 'Identifier' &&
			node.callee.name === 'defineErrors'
		) {
			const [codes] = node.arguments
			found.push(codes?.type === 'ObjectExpression' ? codes.properties.flatMap(errorOf) : [])
		}
	})
	return found
}

/** How many lists of errors a file has. */
export function countErrorLists(root: string, file: string): number {
	return definedErrors(parseFile(root, file)).length
}

function errorOf(property: Node): DefinedError[] {
	if (property.type !== 'Property' || property.computed) {
		return []
	}
	const { key, value } = property
	const status = value.type === 'Literal' && typeof value.value === 'number' ? value.value : null
	if (key.type === 'Identifier') {
		return [{ code: key.name, status }]
	}
	return key.type === 'Literal' && typeof key.value === 'string' ? [{ code: key.value, status }] : []
}
