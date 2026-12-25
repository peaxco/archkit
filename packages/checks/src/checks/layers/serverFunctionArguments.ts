import { parseFile, withoutType } from '../../lib/ast.ts'
import { startsWith } from '../../lib/directives.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

import { isServerFunction } from './serverFunctions.ts'
import { usedUnchecked } from './uncheckedUses.ts'
import type { IsSchema } from './uncheckedUses.ts'

/** Each server function reads its arguments with a schema, and is written out where that can be seen. */
export function checkServerFunctionArguments(root: string, file: string, isSchema: IsSchema): Finding[] {
	if (!isServerFunction(file)) {
		return []
	}
	const parsed = parseFile(root, file)
	if (!startsWith(parsed, 'use server')) {
		return []
	}
	return exportedCode(parsed).flatMap(({ node, callable }) =>
		callable === null
			? [unreadable(parsed, node)]
			: callable.params.flatMap(param => checkArgument(parsed, param, callable.body, isSchema)),
	)
}

function unreadable({ file, lineAt }: ParsedFile, { start }: Node): Finding {
	return {
		rule: 'layers/unreadable-server-function',
		file,
		line: lineAt(start),
		message:
			"Anybody can call what this exports, and its function isn't written here, so nobody sees what it checks.",
		fix: 'Write it out: export async function save(input: Input) { … }. It reads its arguments with a schema, and then calls the other code.',
	}
}

type Callable = { readonly params: readonly Node[]; readonly body: Node }

/** What a file gives to others. callable is null when it isn't a function that is written there. */
type Exported = { readonly node: Node; readonly callable: Callable | null }

function exportedCode({ program }: ParsedFile): Exported[] {
	const own = new Map(program.body.flatMap(declaredIn))
	return program.body.flatMap((node): Exported[] => {
		if (node.type === 'ExportAllDeclaration') {
			return node.exportKind === 'type' ? [] : [{ node, callable: null }]
		}
		if (node.type === 'ExportDefaultDeclaration') {
			const { declaration } = node
			const named = declaration.type === 'Identifier' ? own.get(declaration.name) : undefined
			return [{ node, callable: named ?? callableOf(declaration) }]
		}
		if (node.type !== 'ExportNamedDeclaration' || node.exportKind === 'type') {
			return []
		}
		if (node.declaration !== null) {
			return declaredBy(node.declaration)
		}
		return node.specifiers
			.filter(({ exportKind }) => exportKind !== 'type')
			.map(specifier => {
				const { local } = specifier
				const isOwn = node.source === null && local.type === 'Identifier'
				return { node: specifier, callable: (isOwn ? own.get(local.name) : undefined) ?? null }
			})
	})
}

function declaredBy(declaration: Node): Exported[] {
	// save(id: string): void; only says how the function below it may be called.
	if (declaration.type === 'TSDeclareFunction') {
		return []
	}
	if (declaration.type === 'VariableDeclaration') {
		return declaration.declarations.map(node => ({ node, callable: callableOf(node.init) }))
	}
	return [{ node: declaration, callable: callableOf(declaration) }]
}

/** The functions of a statement at the top of the file, by name. */
function declaredIn(statement: Node): (readonly [string, Callable | null])[] {
	const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
	if (node?.type === 'FunctionDeclaration') {
		return node.id === null ? [] : [[node.id.name, callableOf(node)]]
	}
	return node?.type === 'VariableDeclaration'
		? node.declarations.flatMap(({ id, init }) =>
				id.type === 'Identifier' ? [[id.name, callableOf(init)] as const] : [],
			)
		: []
}

function callableOf(value: Node | null): Callable | null {
	const node = value === null ? null : withoutType(value)
	const isFunction =
		node?.type === 'FunctionDeclaration' ||
		node?.type === 'FunctionExpression' ||
		node?.type === 'ArrowFunctionExpression'
	return isFunction && node.body !== null ? { params: node.params, body: node.body } : null
}

function checkArgument({ file, lineAt }: ParsedFile, param: Node, body: Node, isSchema: IsSchema): Finding[] {
	const name = nameOf(param)
	const unchecked = name === null ? param : usedUnchecked(name, body, isSchema)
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
