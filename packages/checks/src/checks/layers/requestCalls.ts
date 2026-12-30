import {
	isCallExpression,
	isClassDeclaration,
	isFunctionDeclaration,
	isIdentifier,
	isImportDeclaration,
	isInterfaceDeclaration,
	isPropertyAccessExpression,
	isTypeAliasDeclaration,
	isVariableStatement,
} from 'typescript/ast/is'
import { SignatureKind, SymbolFlags, TypeFlags } from 'typescript/sync'
import type { SourceFile } from 'typescript/ast'

import { locate } from '../../lib/location.ts'
import { memberType } from '../../lib/types.ts'
import type { Node, Type, TypedFile, Types } from '../../lib/types.ts'

import { isInside } from './definitions.ts'
import { findRequests } from './globalRules.ts'

/** What a file has at its top level that sends requests. All of it is code. */
type Senders = readonly Node[]

/**
 * Where a file talks to another service: with fetch itself, or through a function that does, such as the client of a
 * service in src/lib. One file further is looked at and no more, and a package is not looked into.
 */
export function findRequestCalls(types: Types, files: readonly string[]): (typed: TypedFile) => readonly Node[] {
	const { checker } = types
	const requestsIn = findRequests(checker)
	const senders = new Map<string, Senders | 'all'>()
	for (const file of files) {
		const typed = types.read(file)
		const source = typed?.nodes[0]?.getSourceFile()
		if (typed === null || source === undefined) {
			continue
		}
		const requests = requestsIn(typed)
		if (isUpstream(file)) {
			senders.set(source.fileName, 'all')
		} else if (requests.length > 0) {
			senders.set(source.fileName, sendersIn(source, requests))
		}
	}
	return typed => {
		const requests = requestsIn(typed)
		return [...requests, ...typed.nodes.filter(node => talks(node, requests, typed))]
	}

	/** sendEmail(user), and sendEmail in users.map(sendEmail). */
	function talks(node: Node, requests: readonly Node[], { typeOf }: TypedFile): boolean {
		const called = isCallExpression(node) ? node.expression : node
		if (called === node && !isNamedArgument(node)) {
			return false
		}
		const answer = called === node ? answerOf(typeOf(node)) : typeOf(node)
		const answersLater = memberType(answer, 'then', checker) !== undefined
		// Such as a function that sends an email and waits for nothing. What gives something else back only prepares it.
		const answersNothing = answer !== undefined && (answer.flags & TypeFlags.Void) !== 0
		if (!answersLater && !answersNothing) {
			return false
		}
		return definitionsOf(called).some(definition => {
			const source = definition.getSourceFile()
			if (source.fileName === node.getSourceFile().fileName) {
				return requests.some(request => isInside(request, definition))
			}
			const found = senders.get(source.fileName)
			if (found === undefined || found === 'all') {
				return found === 'all' && answersLater
			}
			const statement = source.statements.find(one => isInside(definition, one))
			// send() of the type Mailer says nothing about what it does, so what stands beside it decides.
			return statement !== undefined && isType(statement) ? answersLater : found.some(one => one === statement)
		})
	}

	function answerOf(type: Type | undefined): Type | undefined {
		const [signature] = type ? checker.getSignaturesOfType(type, SignatureKind.Call) : []
		return signature && checker.getReturnTypeOfSignature(signature)
	}

	function definitionsOf(called: Node): Node[] {
		const name = isPropertyAccessExpression(called) ? called.name : called
		const symbol = checker.getSymbolAtLocation(name)
		const isAlias = symbol !== undefined && (symbol.flags & SymbolFlags.Alias) !== 0
		const definitions = (isAlias ? checker.getAliasedSymbol(symbol) : symbol)?.declarations ?? []
		return definitions.flatMap(definition => definition.resolve() ?? [])
	}
}

/** The statements with a request in them, and those that name one of these, such as a client that uses post(). */
function sendersIn(source: SourceFile, requests: readonly Node[]): Senders {
	const code = source.statements.filter(statement => !isType(statement) && !isImportDeclaration(statement))
	const found = new Set<Node>(code.filter(statement => requests.some(request => isInside(request, statement))))
	// A Set also goes through what is added on the way.
	for (const sender of found) {
		const names = new Set(namesOf(sender))
		for (const statement of code.filter(one => mentions(one, names))) {
			found.add(statement)
		}
	}
	return [...found]
}

function namesOf(statement: Node): string[] {
	if (isVariableStatement(statement)) {
		return statement.declarationList.declarations.map(({ name }) => name.getText())
	}
	const isNamed = isFunctionDeclaration(statement) || isClassDeclaration(statement)
	return isNamed && statement.name !== undefined ? [statement.name.text] : []
}

function mentions(node: Node, names: ReadonlySet<string>): boolean {
	return isIdentifier(node)
		? names.has(node.text)
		: node.forEachChild(child => mentions(child, names) || undefined) === true
}

function isType(statement: Node): boolean {
	return isTypeAliasDeclaration(statement) || isInterfaceDeclaration(statement)
}

/** sendEmail in users.map(sendEmail). */
export function isNamedArgument(node: Node): boolean {
	const { parent } = node
	return (
		(isIdentifier(node) || isPropertyAccessExpression(node)) &&
		isCallExpression(parent) &&
		parent.expression !== node
	)
}

/** In a Waku app, a domain's functions that ask another service. */
function isUpstream(file: string): boolean {
	const location = locate(file)
	return location.kind === 'domainFolder' && location.folder === 'upstream'
}
