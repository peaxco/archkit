import { realpathSync } from 'node:fs'
import path from 'node:path'

import { SyntaxKind } from 'typescript/unstable/ast'
import {
	isCallExpression,
	isElementAccessExpression,
	isIdentifier,
	isPropertyAccessExpression,
	isPropertyAssignment,
	isTypeNode,
} from 'typescript/unstable/ast/is'
import { API } from 'typescript/unstable/sync'
import type { Node, SourceFile } from 'typescript/unstable/ast'
import type { Checker, Type, Symbol as TypeSymbol } from 'typescript/unstable/sync'

import { lineIndex } from './lines.ts'
import { keepUntilShared } from './sharedWork.ts'

export type { Checker, Node, Type }

export type TypedFile = {
	readonly file: string
	/** Every node that is code, parents first. */
	readonly nodes: readonly Node[]
	readonly checker: Checker
	/** The type of a name, a member or a call. */
	readonly typeOf: (node: Node) => Type | undefined
	readonly lineOf: (node: Node) => number
}

type Types = {
	readonly checker: Checker
	/** The file with its types, or null when tsconfig.json leaves it out. "setup" reports such a file. */
	readonly read: (file: string) => TypedFile | null
}

/**
 * Asks the compiler what things really are, so a rule holds under any name. This part of TypeScript is called unstable, so
 * package.json names one exact version. Without a project that can be read, read gets null.
 */
export function withTypes<Result>(root: string, read: (types: Types | null) => Result): Result {
	const realRoot = realpathSync(root)
	const known = sessions.get(realRoot)
	if (known !== undefined) {
		return read(known.types)
	}
	const session = openSession(realRoot)
	const forget = () => {
		session.api.close()
		sessions.delete(realRoot)
	}
	if (keepUntilShared(forget)) {
		sessions.set(realRoot, session)
		return read(session.types)
	}
	try {
		return read(session.types)
	} finally {
		session.api.close()
	}
}

type Session = { readonly api: API; readonly types: Types | null }

/**
 * The compilers opened during sharedWork, by folder: setup and layers both ask one. Starting it and reading the project is
 * most of what a question costs.
 */
const sessions = new Map<string, Session>()

function openSession(realRoot: string): Session {
	const api = new API({ cwd: realRoot })
	const config = path.join(realRoot, 'tsconfig.json')
	const project = api.updateSnapshot({ openProjects: [config] }).getProject(config)
	if (project === undefined) {
		return { api, types: null }
	}
	const { checker, program } = project
	const files = new Map<string, TypedFile | null>()
	const read = (file: string) => {
		const source = program.getSourceFile(path.join(realRoot, file))
		return source === undefined ? null : typedFile(file, source, checker)
	}
	return {
		api,
		types: {
			checker,
			read: file => {
				const typed = files.has(file) ? (files.get(file) ?? null) : read(file)
				files.set(file, typed)
				return typed
			},
		},
	}
}

/** The type of a member, such as fetch of window. */
export function memberType(owner: Type | undefined, name: string, checker: Checker): Type | undefined {
	const member = owner && checker.getPropertyOfType(owner, name)
	return member && checker.getTypeOfSymbol(member)
}

/** Whether a file with such a path declares it. */
export function isDeclaredIn(symbol: TypeSymbol | undefined, place: RegExp): boolean {
	return symbol?.declarations.some(({ path: file }) => place.test(file)) ?? false
}

/** Each question to the compiler goes to another process, so a file asks for all its types at once. */
function typedFile(file: string, source: SourceFile, checker: Checker): TypedFile {
	const nodes = valueNodes(source)
	const values = nodes.filter(isValue)
	const types = new Map(checker.getTypeAtLocation(values).map((type, index) => [values[index], type]))
	const lineAt = lineIndex(source.text)
	return {
		file,
		nodes,
		checker,
		typeOf: node => types.get(node),
		lineOf: node => lineAt(node.getStart(source)),
	}
}

/** These name something that belongs to their parent. The compiler needs long for them, above all in JSX. */
const ONLY_NAMES = new Set<SyntaxKind>([
	SyntaxKind.JsxAttribute,
	SyntaxKind.JsxClosingElement,
	SyntaxKind.JsxOpeningElement,
	SyntaxKind.JsxSelfClosingElement,
])

function isValue(node: Node): boolean {
	if (isIdentifier(node)) {
		return !isOnlyName(node)
	}
	return isPropertyAccessExpression(node) || isElementAccessExpression(node) || isCallExpression(node)
}

function isOnlyName(node: Node): boolean {
	const { parent } = node
	if (isPropertyAccessExpression(parent)) {
		return parent.name === node
	}
	if (isPropertyAssignment(parent)) {
		return parent.name === node
	}
	return ONLY_NAMES.has(parent.kind)
}

/** Types are left out: they are gone when the code runs. */
function valueNodes(root: Node): Node[] {
	const found: Node[] = [root]
	root.forEachChild(child => {
		if (!isTypeNode(child)) {
			found.push(...valueNodes(child))
		}
	})
	return found
}
