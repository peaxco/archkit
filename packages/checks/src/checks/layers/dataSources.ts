import { isBindingElement, isCallExpression, isIdentifier, isPropertyAccessExpression } from 'typescript/ast/is'
import { SymbolFlags, TypeFlags } from 'typescript/sync'
import type { Node as AstNode, CallExpression } from 'typescript/ast'
import type { Symbol as TypeSymbol } from 'typescript/sync'

import { hasServer } from '../../lib/config.ts'
import { isDeclaredIn, memberType } from '../../lib/types.ts'
import type { ProjectKind } from '../../lib/config.ts'
import type { Checker, Node, Type, TypedFile } from '../../lib/types.ts'

import { isLoose } from './looseTypes.ts'
import { requestPart } from './requestParts.ts'

export type DataSource = {
	readonly node: Node
	/** value: the data itself. parser: a function such as JSON.parse that is handed to another one. name: const { data } = … */
	readonly kind: 'value' | 'parser' | 'name'
	/** The part of a request it comes from, as validate() calls it. */
	readonly request: string | null
}

/** What the platform and packages call the data they got: a message, history.state, the answer of IndexedDB or axios. */
const MEMBERS = new Set(['data', 'result', 'state'])
/** Their data has the type that somebody writes between < and >. Only "unknown" makes no promise. */
const PROMISING = new Set(['AxiosResponse', 'MessageEvent'])
/** What TypeScript itself declares, such as Array and the browser. */
const LANGUAGE = /(?:^|\/)lib\.[\w.]+\.d\.ts$/

const value = (node: Node): DataSource => ({ node, kind: 'value', request: null })

/** Where data comes from: JSON, a package that returns any, a message or an answer, and each part of a request. */
export function findDataSources(checker: Checker, kind: ProjectKind): (typed: TypedFile) => DataSource[] {
	const parsers = findParsers(checker)
	return typed => {
		const calls = typed.nodes.filter(isCallExpression)
		const isParser = (node: Node) => parsers.has(typed.typeOf(node)?.id ?? -1)
		return [
			...calls.filter(call => isParser(call.expression) || isLooseCall(call, typed)).map(value),
			...calls.filter(call => promisesJson(call, typed)).map(value),
			...typed.nodes
				.filter(node => isParser(node) && isHandedOn(node))
				.map(node => ({ ...value(node), kind: 'parser' as const })),
			...members(typed).map(value),
			...names(typed).map(node => ({ ...value(node), kind: 'name' as const })),
			...(hasServer(kind) ? calls : []).flatMap(call => {
				const request = requestPart(call, typed)
				return request === null ? [] : [{ ...value(call), request }]
			}),
		]
	}
}

/** The functions of the language that turn text from anywhere into any. Their types have the same ID under any name. */
function findParsers(checker: Checker): ReadonlySet<number> {
	const json = checker.resolveName('JSON', SymbolFlags.Value)
	const response = checker.resolveName('Response', SymbolFlags.Interface)
	const owners = [
		{ type: json && checker.getTypeOfSymbol(json), member: 'parse' },
		{ type: response && checker.getDeclaredTypeOfSymbol(response), member: 'json' },
	]
	return new Set(
		owners.flatMap(({ type, member }) => {
			const found = memberType(type, member, checker)
			return found === undefined || found.flags === TypeFlags.Any ? [] : [found.id]
		}),
	)
}

function isHandedOn(node: AstNode): boolean {
	const { parent } = node
	return isCallExpression(parent) && parent.expression !== node
}

/** A call of a package that gives back any. The language does that without any data too, such as Array(3). */
function isLooseCall(call: CallExpression, { checker, typeOf }: TypedFile): boolean {
	if (!isLoose(typeOf(call), TypeFlags.Any, checker)) {
		return false
	}
	const symbol = typeOf(call.expression)?.getSymbol()
	return symbol !== undefined && isFromPackage(symbol)
}

/** Cloudflare's response.json<T>(): T is what somebody asks for. */
function promisesJson(call: CallExpression, { checker, typeOf }: TypedFile): boolean {
	const { expression } = call
	if (!isPropertyAccessExpression(expression) || expression.name.text !== 'json' || call.arguments.length > 0) {
		return false
	}
	if (isLoose(typeOf(call), TypeFlags.AnyOrUnknown, checker)) {
		return false
	}
	return (checker.getResolvedSignature(call)?.getTarget()?.getTypeParameters().length ?? 0) > 0
}

function members({ checker, nodes, typeOf }: TypedFile): Node[] {
	const found = nodes.filter(isPropertyAccessExpression).filter(node => MEMBERS.has(node.name.text))
	const symbols = checker.getSymbolAtLocation(found.map(({ name }) => name))
	return found.filter((node, index) => {
		const member = symbols[index]
		return member !== undefined && isUnchecked(typeOf(node), member, member.getParent()?.name, checker)
	})
}

/** const { data } = event. Only the type of the whole can say unknown here, such as MessageEvent<unknown>. */
function names({ checker, nodes, typeOf }: TypedFile): Node[] {
	const found = nodes.filter(isBindingElement).flatMap(({ name, propertyName, parent }) => {
		const key = propertyName ?? name
		const isMember = key !== undefined && isIdentifier(key) && MEMBERS.has(key.text)
		return isMember && name !== undefined ? [{ name, whole: parent }] : []
	})
	const owners = checker.getTypeAtLocation(found.map(({ whole }) => whole))
	return found.flatMap(({ name }, index) => {
		const owner = owners[index]?.getSymbol()
		return owner !== undefined && isUnchecked(typeOf(name), owner, owner.name, checker) ? [name] : []
	})
}

/** Declared by the platform or a package, as any or as what somebody promised. */
function isUnchecked(type: Type | undefined, symbol: TypeSymbol, owner: string | undefined, checker: Checker): boolean {
	if (type === undefined || (type.flags & TypeFlags.Unknown) !== 0 || !isFromOutside(symbol)) {
		return false
	}
	return PROMISING.has(owner ?? '') || isLoose(type, TypeFlags.Any, checker)
}

function isFromPackage(symbol: TypeSymbol): boolean {
	return symbol.declarations.some(({ path }) => !LANGUAGE.test(path) && path.includes('/node_modules/'))
}

function isFromOutside(symbol: TypeSymbol): boolean {
	return isDeclaredIn(symbol, LANGUAGE) || isFromPackage(symbol)
}
