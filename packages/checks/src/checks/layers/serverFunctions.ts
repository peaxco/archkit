import { walk } from '../../lib/ast.ts'
import { linesOf, startsWith } from '../../lib/directives.ts'
import { locate } from '../../lib/location.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

const PARSERS: ReadonlySet<string> = new Set(['parse', 'parseAsync', 'safeParse', 'safeParseAsync'])

/**
 * Everything that a file with 'use server' exports can be called by anybody on the internet, with any arguments. So these
 * files have a folder of their own, where a review finds them, and each reads its arguments with a schema.
 */
export function checkServerFunctions(parsed: ParsedFile): Finding[] {
	if (!isServerFunction(parsed.file)) {
		return linesOf(parsed, 'use server').map(line => ({
			rule: 'layers/server-function-place',
			file: parsed.file,
			line,
			message: "Anybody can call what stands under 'use server', and only serverFunctions/ may hold that.",
			fix: 'Move it to src/domains/<domain>/serverFunctions/<name>/index.ts.',
		}))
	}
	if (!startsWith(parsed, 'use server')) {
		return [
			{
				rule: 'layers/server-function-directive',
				file: parsed.file,
				line: 1,
				message:
					"Without 'use server' at the top, this is no server function, and its code is sent to the browser.",
				fix: "Make 'use server' the first line of the file.",
			},
		]
	}
	return exportedFunctions(parsed).flatMap(({ params, body }) =>
		params.flatMap(param => checkArgument(parsed, param, body)),
	)
}

/** The index.ts of a server function. What stands beside it helps it, and nobody calls that from outside. */
function isServerFunction(file: string): boolean {
	const location = locate(file)
	return (
		location.kind === 'domainFolder' &&
		location.folder === 'serverFunctions' &&
		location.rest.length === 2 &&
		location.rest[1] === 'index.ts'
	)
}

type Callable = { readonly params: readonly Node[]; readonly body: Node }

function exportedFunctions({ program }: ParsedFile): Callable[] {
	const exported = new Set(
		program.body.flatMap(node =>
			node.type === 'ExportNamedDeclaration'
				? node.specifiers.flatMap(({ local }) => (local.type === 'Identifier' ? [local.name] : []))
				: [],
		),
	)
	return program.body.flatMap(node => {
		if (node.type === 'ExportNamedDeclaration' && node.declaration !== null) {
			return namedFunctions(node.declaration).map(({ callable }) => callable)
		}
		return namedFunctions(node)
			.filter(({ name }) => exported.has(name))
			.map(({ callable }) => callable)
	})
}

function namedFunctions(node: Node): { readonly name: string; readonly callable: Callable }[] {
	if (node.type === 'FunctionDeclaration') {
		return node.id === null || node.body === null
			? []
			: [{ name: node.id.name, callable: { params: node.params, body: node.body } }]
	}
	if (node.type !== 'VariableDeclaration') {
		return []
	}
	return node.declarations.flatMap(({ id, init }) => {
		const isFunction = init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression'
		return id.type === 'Identifier' && isFunction && init.body !== null
			? [{ name: id.name, callable: { params: init.params, body: init.body } }]
			: []
	})
}

function checkArgument({ file, lineAt }: ParsedFile, param: Node, body: Node): Finding[] {
	const name = nameOf(param)
	const unchecked = name === null ? param : usedUnchecked(name, body)
	if (unchecked === null) {
		return []
	}
	return [
		{
			rule: 'layers/unchecked-argument',
			file,
			line: lineAt(unchecked.start),
			message: 'Anybody can send this argument, whatever its type says, and nothing has checked it.',
			fix: 'Take it whole, and use it only in schema.parse(input) or schema.safeParse(input), as the first thing the function does.',
		},
	]
}

/** Null for one that is taken apart on the spot, before a schema can see it. */
function nameOf(param: Node): string | null {
	if (param.type === 'AssignmentPattern') {
		return nameOf(param.left)
	}
	if (param.type === 'RestElement') {
		return nameOf(param.argument)
	}
	return param.type === 'Identifier' ? param.name : null
}

/** The first use of this name outside the arguments of a schema. */
function usedUnchecked(name: string, body: Node): Node | null {
	const found: Node[] = []
	const names = new Set<Node>()
	walk(
		body,
		node => {
			// input.id reads "input", and "id" is only a name.
			if (node.type === 'MemberExpression' && !node.computed) {
				names.add(node.property)
			}
			if (node.type === 'Property' && !node.computed && !node.shorthand) {
				names.add(node.key)
			}
			if (node.type === 'Identifier' && node.name === name && !names.has(node)) {
				found.push(node)
			}
		},
		node => !isParsing(node),
	)
	return found[0] ?? null
}

function isParsing(node: Node): boolean {
	if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') {
		return false
	}
	const { object, property } = node.callee
	const isJson = object.type === 'Identifier' && object.name === 'JSON'
	return property.type === 'Identifier' && PARSERS.has(property.name) && !isJson
}
