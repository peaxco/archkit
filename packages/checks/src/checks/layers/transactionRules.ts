import {
	isArrayLiteralExpression,
	isArrowFunction,
	isBindingElement,
	isCallExpression,
	isElementAccessExpression,
	isFunctionExpression,
	isIdentifier,
	isObjectBindingPattern,
	isObjectLiteralExpression,
	isParenthesizedExpression,
	isPropertyAccessExpression,
	isPropertyAssignment,
	isReturnStatement,
	isSpreadAssignment,
	isStringLiteral,
	isVariableDeclaration,
} from 'typescript/ast/is'
import type { ObjectLiteralElementLike } from 'typescript/ast'

import { isDeclaredIn, memberType } from '../../lib/types.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Checker, Node, Type, TypedFile, Types } from '../../lib/types.ts'

import { CONNECTION } from './databaseRules.ts'
import { isFromBefore, isInside, nameOf, unwrap } from './definitions.ts'
import { findRequestCalls, isNamedArgument } from './requestCalls.ts'
import { functionAround } from './safeUses.ts'

type Transaction = {
	/** The function that runs in it. */
	readonly work: Node
	/** What it was opened on, such as services.db. */
	readonly connection: Node
	/** The name of that connection, such as db. Another one is another database. */
	readonly name: string
	/** Biome reports db inside db.transaction(), and an editor underlines that. It knows no other form. */
	readonly biomeSees: 'db' | 'nothing'
}

type Text = Pick<Finding, 'rule' | 'message' | 'fix'>

const TESTING = 'src/testing/'

/**
 * Inside db.transaction(async tx => ...) all work goes through tx, and nothing asks another service. A function that is
 * written elsewhere and only named there is not followed.
 */
export function watchTransactions(types: Types, files: readonly string[]): (typed: TypedFile) => Finding[] {
	// Most files open no transaction, and then nobody needs to know who sends requests.
	let requestCalls: ReturnType<typeof findRequestCalls> | null = null
	return typed => {
		const transactions = typed.file.startsWith(TESTING) ? [] : withoutParts(transactionsIn(typed), typed.checker)
		if (transactions.length === 0) {
			return []
		}
		requestCalls ??= findRequestCalls(types, files)
		const requests = requestCalls(typed)
		return transactions.flatMap(transaction => {
			const report = (nodes: readonly Node[], text: Text) =>
				nodes
					.filter(
						node => isInside(node, transaction.work) && !runsAfter(node, transaction.work, typed.checker),
					)
					.map(node => ({ ...text, file: typed.file, line: typed.lineOf(node) }))
			return [...report(oldConnections(transaction, typed), OLD_CONNECTION), ...report(requests, REQUEST)]
		})
	}
}

function transactionsIn({ nodes, typeOf, checker }: TypedFile): Transaction[] {
	return nodes.filter(isCallExpression).flatMap(({ expression, arguments: [work] }) => {
		if (work === undefined || !(isArrowFunction(work) || isFunctionExpression(work))) {
			return []
		}
		if (!isPropertyAccessExpression(expression) || expression.name.text !== 'transaction') {
			return []
		}
		const connection = unwrap(expression.expression)
		const name = isConnection(typeOf(connection), checker) ? nameOf(connection, checker) : null
		return name === null
			? []
			: [
					{
						work,
						connection,
						name,
						biomeSees: expression.expression.getText() === 'db' ? ('db' as const) : ('nothing' as const),
					},
				]
	})
}

/** tx.transaction() inside another one is a part of it, so there the first tx is still right. */
function withoutParts(transactions: readonly Transaction[], checker: Checker): Transaction[] {
	return transactions.filter(
		({ work, connection }) =>
			!transactions.some(
				other =>
					other.work !== work && isInside(work, other.work) && !isFromBefore(connection, other.work, checker),
			),
	)
}

/** Where the connection from before the transaction is used, or an object passed on that still holds it. */
function oldConnections({ work, name, biomeSees }: Transaction, typed: TypedFile): Node[] {
	const { nodes, typeOf, checker } = typed
	return nodes.filter(node => {
		if (!isInside(node, work) || !isValueUse(node) || node.getText() === biomeSees) {
			return false
		}
		const type = typeOf(node)
		const isOld = isConnection(type, checker)
			? nameOf(node, checker) === name
			: holdsConnection(type, name, checker) && isPassedOn(node, name, typed)
		return isOld && isFromBefore(node, work, checker)
	})
}

/** In a function that the transaction gives back, or puts in a list from outside: () => sendEmail(user). */
function runsAfter(node: Node, work: Node, checker: Checker): boolean {
	if (node === work) {
		return false
	}
	const isFunction = isArrowFunction(node) || isFunctionExpression(node)
	return (
		((isFunction || isNamedArgument(node)) && isKept(node, work, checker)) || runsAfter(node.parent, work, checker)
	)
}

function isKept(node: Node, work: Node, checker: Checker): boolean {
	const { parent } = node
	if (isReturnStatement(parent)) {
		return functionAround(parent) === work
	}
	return parent === work || isPushedOut(node, work, checker) || (isPart(node) && isKept(parent, work, checker))
}

/** later.push(node), when later was there before the transaction. */
function isPushedOut(node: Node, work: Node, checker: Checker): boolean {
	const { parent } = node
	if (!isCallExpression(parent) || !isPropertyAccessExpression(parent.expression)) {
		return false
	}
	const { name, expression } = parent.expression
	return parent.expression !== node && name.text === 'push' && isFromBefore(expression, work, checker)
}

/** Of { key: node } or [node]. */
function isPart({ parent }: Node): boolean {
	return (
		isParenthesizedExpression(parent) ||
		isPropertyAssignment(parent) ||
		isObjectLiteralExpression(parent) ||
		isArrayLiteralExpression(parent)
	)
}

/** By its member, because drizzle() returns the class of Drizzle and { $client } in one. */
function isConnection(type: Type | undefined, checker: Checker): boolean {
	const known = type && checker.getNonNullableType(type)
	return known !== undefined && isDeclaredIn(checker.getPropertyOfType(known, 'transaction'), CONNECTION)
}

/** Such as Services, which holds db. */
function holdsConnection(type: Type | undefined, name: string, checker: Checker): boolean {
	return isConnection(memberType(type, name, checker), checker)
}

/** services or services.db, and not the name that a variable, a field or a parameter gets. */
function isValueUse(node: Node): boolean {
	const { parent } = node
	if (isPropertyAccessExpression(node) || isElementAccessExpression(node)) {
		return true
	}
	return (
		isIdentifier(node) &&
		!isBindingElement(parent) &&
		!(isPropertyAccessExpression(parent) && parent.name === node) &&
		!(isVariableDeclaration(parent) && parent.name === node)
	)
}

/** The whole object goes on, with its connection: not services.log, { ...services, db: tx } or const { log } = services. */
function isPassedOn(node: Node, name: string, typed: TypedFile): boolean {
	const { parent } = node
	if (isPropertyAccessExpression(parent) || isElementAccessExpression(parent)) {
		return parent.expression !== node
	}
	if (isVariableDeclaration(parent) && isObjectBindingPattern(parent.name)) {
		return parent.name.elements.some(
			({ propertyName, name: own, dotDotDotToken }) =>
				dotDotDotToken !== undefined || (propertyName ?? own)?.getText() === name,
		)
	}
	if (isSpreadAssignment(parent) && isObjectLiteralExpression(parent.parent)) {
		const { properties } = parent.parent
		const later = properties.slice(properties.indexOf(parent) + 1)
		if (later.some(property => replaces(property, name, typed))) {
			return false
		}
	}
	return !isTakenWithout(node, name, typed)
}

/** db: tx, or a spread with a db of its own, which is looked at by itself. */
function replaces(property: ObjectLiteralElementLike, name: string, { typeOf, checker }: TypedFile): boolean {
	if (isSpreadAssignment(property)) {
		return holdsConnection(typeOf(property.expression), name, checker)
	}
	const key = property.name
	return key !== undefined && (isIdentifier(key) || isStringLiteral(key)) && key.text === name
}

/** What gets it only asks for other things, such as { log }. */
function isTakenWithout(node: Node, name: string, { checker }: TypedFile): boolean {
	const wanted = isIdentifier(node) || isPropertyAccessExpression(node) ? checker.getContextualType(node) : undefined
	return wanted?.isObjectType() === true && checker.getPropertyOfType(wanted, name) === undefined
}

const OLD_CONNECTION: Text = {
	rule: 'layers/outside-its-transaction',
	message:
		"This uses the connection from before the transaction, so a rollback doesn't undo it, and it can wait for ever for a row that the transaction has locked.",
	fix: 'Pass tx, or { ...services, db: tx } where services are expected. What must stay after a rollback goes after the transaction.',
}

const REQUEST: Text = {
	rule: 'layers/request-in-transaction',
	message:
		"This calls another service inside a transaction. A rollback can't undo it, and rows stay locked until it answers.",
	fix: 'Call it after the transaction. If it may not get lost, save a job in the transaction instead.',
}
