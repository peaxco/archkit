import { EVERYTHING, walk, withoutType } from '../../lib/ast.ts'
import type { ImportedModule, Node, ParsedFile } from '../../lib/ast.ts'

/**
 * What import() and require() take, as far as the code around them says it: const { a } = await import('x'),
 * (await import('x')).a and import('x').then(({ a }) => ...). By the offset where the call starts.
 */
export function lazyNames({ program, source }: ParsedFile): ReadonlyMap<number, readonly string[]> {
	const names = new Map<number, readonly string[]>()
	if (!/\b(?:import|require)\s*\(/.test(source)) {
		return names
	}
	const add = (call: Node | null, taken: readonly string[] | null) => {
		if (call !== null && taken !== null) {
			names.set(call.start, taken)
		}
	}
	walk(program, node => {
		if (node.type === 'VariableDeclarator' && node.init !== null) {
			add(loaded(node.init), namesOfPattern(node.id))
		}
		if (node.type === 'MemberExpression') {
			add(loaded(node.object), nameOfMember(node))
		}
		if (node.type === 'CallExpression') {
			const callback = node.arguments[0]
			add(thenOfImport(node.callee), callback === undefined ? null : namesOfCallback(callback))
		}
	})
	return names
}

/** The call whose module this is: import() once awaited, or require(). */
function loaded(node: Node): Node | null {
	const value = withoutType(node)
	if (value.type === 'AwaitExpression') {
		const promise = withoutType(value.argument)
		return promise.type === 'ImportExpression' ? promise : null
	}
	return isRequire(value) ? value : null
}

function thenOfImport(callee: Node): Node | null {
	if (callee.type !== 'MemberExpression' || nameOfMember(callee)?.[0] !== 'then') {
		return null
	}
	const promise = withoutType(callee.object)
	return promise.type === 'ImportExpression' ? promise : null
}

function namesOfCallback(node: Node): string[] | null {
	const parameter =
		node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression' ? node.params[0] : undefined
	return parameter === undefined ? null : namesOfPattern(parameter)
}

/** Null when it says nothing about the names: a variable, ...rest, or a key that is computed. */
function namesOfPattern(pattern: Node): string[] | null {
	if (pattern.type !== 'ObjectPattern') {
		return null
	}
	const names = pattern.properties.map(property =>
		property.type === 'Property' && !property.computed ? nameOfKey(property.key) : null,
	)
	return names.every(name => name !== null) ? names : null
}

function nameOfMember(node: Extract<Node, { type: 'MemberExpression' }>): string[] | null {
	const name = node.computed ? fixedText(node.property) : nameOfKey(node.property)
	return name === null ? null : [name]
}

function nameOfKey(key: Node): string | null {
	return key.type === 'Identifier' ? key.name : fixedText(key)
}

type Call = Extract<Node, { type: 'CallExpression' }>

function isRequire(node: Node): node is Call {
	return node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'require'
}

/** require('x') and import x = require('x'), which are no imports to the parser. */
export function requires({ program, source, lineAt }: ParsedFile): ImportedModule[] {
	const found: ImportedModule[] = []
	if (!source.includes('require')) {
		return found
	}
	const add = (path: Node | undefined, start: number) => {
		const specifier = path === undefined ? null : fixedText(path)
		if (specifier !== null) {
			found.push({ specifier, kind: 'value', names: [EVERYTHING], start, line: lineAt(start) })
		}
	}
	walk(program, node => {
		if (isRequire(node)) {
			add(node.arguments[0], node.start)
		}
		if (node.type === 'TSImportEqualsDeclaration' && node.moduleReference.type === 'TSExternalModuleReference') {
			add(node.importKind === 'type' ? undefined : node.moduleReference.expression, node.start)
		}
	})
	return found
}

/** A text written out, also in backquotes. */
function fixedText(node: Node): string | null {
	if (node.type === 'Literal') {
		return typeof node.value === 'string' ? node.value : null
	}
	return node.type === 'TemplateLiteral' && node.expressions.length === 0
		? (node.quasis[0]?.value.cooked ?? null)
		: null
}
