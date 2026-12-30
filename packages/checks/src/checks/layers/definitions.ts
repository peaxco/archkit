import { SyntaxKind } from 'typescript/ast'
import {
	isAsExpression,
	isBindingElement,
	isElementAccessExpression,
	isIdentifier,
	isNonNullExpression,
	isParenthesizedExpression,
	isPropertyAccessExpression,
	isShorthandPropertyAssignment,
	isStringLiteral,
	isVariableDeclaration,
} from 'typescript/ast/is'
import type { Symbol as TypeSymbol } from 'typescript/sync'

import type { Checker, Node } from '../../lib/types.ts'

export function isInside(node: Node, outer: Node): boolean {
	return node.pos >= outer.pos && node.end <= outer.end
}

/** What it is made of was there before the transaction began. */
export function isFromBefore(node: Node, work: Node, checker: Checker): boolean {
	const inner = unwrap(node)
	if (isPropertyAccessExpression(inner) || isElementAccessExpression(inner)) {
		return isFromBefore(inner.expression, work, checker)
	}
	if (inner.kind === SyntaxKind.ThisKeyword) {
		return true
	}
	const defined = definitionOf(inner, checker)
	return (
		defined !== undefined &&
		!(defined.getSourceFile().fileName === work.getSourceFile().fileName && isInside(defined, work))
	)
}

/** services.db for (services.db)!, and for services.db as Db. */
export function unwrap(node: Node): Node {
	return isNonNullExpression(node) || isParenthesizedExpression(node) || isAsExpression(node)
		? unwrap(node.expression)
		: node
}

/** What a connection was called where it came from: db for services.db, and for main after const { db: main } = services. */
export function nameOf(node: Node, checker: Checker): string | null {
	const inner = unwrap(node)
	if (isPropertyAccessExpression(inner)) {
		return inner.name.text
	}
	if (isElementAccessExpression(inner)) {
		return isStringLiteral(inner.argumentExpression) ? inner.argumentExpression.text : null
	}
	return isIdentifier(inner) ? (firstName(definitionOf(inner, checker), checker) ?? inner.text) : null
}

/** For a variable that was taken out of something, or is another name for it. */
function firstName(defined: Node | undefined, checker: Checker): string | null {
	if (defined === undefined) {
		return null
	}
	if (isBindingElement(defined)) {
		return (defined.propertyName ?? defined.name)?.getText() ?? null
	}
	if (!isVariableDeclaration(defined) || defined.initializer === undefined) {
		return null
	}
	// Only back to what was there earlier: const db: Db = db is a mistake, and would go on for ever.
	const source = definitionOf(unwrap(defined.initializer), checker)
	return source !== undefined && source.pos >= defined.pos ? null : nameOf(defined.initializer, checker)
}

function definitionOf(node: Node, checker: Checker): Node | undefined {
	return isIdentifier(node) ? symbolOf(node, checker)?.declarations[0]?.resolve() : undefined
}

/** For db in { db }, the compiler names the new field first, and not the variable. */
function symbolOf(node: Node, checker: Checker): TypeSymbol | undefined {
	return isShorthandPropertyAssignment(node.parent)
		? checker.getShorthandAssignmentValueSymbol(node.parent)
		: checker.getSymbolAtLocation(node)
}
