import { SyntaxKind } from 'typescript/unstable/ast'
import {
	isArrowFunction,
	isBinaryExpression,
	isCallExpression,
	isConditionalExpression,
	isExpression,
	isFunctionExpression,
	isFunctionLikeDeclaration,
	isIdentifier,
	isNewExpression,
	isPrefixUnaryExpression,
	isPropertyAccessExpression,
	isReturnStatement,
} from 'typescript/unstable/ast/is'
import { SignatureKind, TypeFlags } from 'typescript/unstable/sync'
import type { BinaryExpression, CallExpression, NewExpression } from 'typescript/unstable/ast'

import type { Node, Type, TypedFile } from '../../lib/types.ts'

import { isLoose, isPlain } from './looseTypes.ts'
import type { DataSource } from './dataSources.ts'

/** Nobody uses the value, or somebody asks a question about it and gets yes or no. */
const ASKING = new Set<SyntaxKind>([
	SyntaxKind.ExpressionStatement,
	SyntaxKind.IfStatement,
	SyntaxKind.TypeOfExpression,
	SyntaxKind.VoidExpression,
	SyntaxKind.WhileStatement,
])
const COMPARISONS = new Set<SyntaxKind>([
	SyntaxKind.EqualsEqualsToken,
	SyntaxKind.EqualsEqualsEqualsToken,
	SyntaxKind.ExclamationEqualsToken,
	SyntaxKind.ExclamationEqualsEqualsToken,
	SyntaxKind.InstanceOfKeyword,
])
const CHOOSING = new Set<SyntaxKind>([
	SyntaxKind.AmpersandAmpersandToken,
	SyntaxKind.BarBarToken,
	SyntaxKind.QuestionQuestionToken,
])
const WRAPPING = new Set<SyntaxKind>([
	SyntaxKind.ArrayLiteralExpression,
	SyntaxKind.ArrowFunction,
	SyntaxKind.AwaitExpression,
	SyntaxKind.ConditionalExpression,
	SyntaxKind.NonNullExpression,
	SyntaxKind.ObjectLiteralExpression,
	SyntaxKind.ParenthesizedExpression,
])
/** One entry of a list or an object. */
const ENTRIES = new Set<SyntaxKind>([
	SyntaxKind.PropertyAssignment,
	SyntaxKind.SpreadAssignment,
	SyntaxKind.SpreadElement,
])

type Call = CallExpression | NewExpression
type Argument = Node & { readonly parent: Call }

/** Follows a value to where it ends up. Safe is a place that expects unknown, such as the argument of schema.parse. */
export function createUseCheck(typed: TypedFile, sources: readonly DataSource[]): (source: DataSource) => boolean {
	const { checker, typeOf } = typed
	const data = new Set(sources.map(({ node }) => node))

	const isSafe = (node: Node, takesAny: boolean): boolean => {
		if (isAsked(node, takesAny) || isReadNext(node)) {
			return true
		}
		const expected = isExpression(node) ? checker.getContextualType(node) : undefined
		if (isLoose(expected, TypeFlags.Unknown, checker)) {
			return true
		}
		if (!isFunctionValue(node) && !isOpen(expected)) {
			return false
		}
		if (isArgument(node)) {
			return isSafeArgument(node, expected, takesAny)
		}
		const next = passedTo(node)
		return next !== null && isSafe(next, takesAny)
	}

	const isSafeArgument = (node: Argument, expected: Type | undefined, takesAny: boolean): boolean => {
		if (isGeneric(node.parent)) {
			return isSafeResult(node.parent)
		}
		return takesAny && (isFunctionValue(node) || isLoose(expected, TypeFlags.Any, checker))
	}

	/** What goes into JSON.parse is judged by what comes out. */
	const isParsedLater = (node: Node): boolean => {
		if (data.has(node.parent)) {
			return true
		}
		const next = passedTo(node)
		return next !== null && !isFunctionValue(next) && isParsedLater(next)
	}

	/** response.json().then(schema.parse), and .then((body: unknown) => ...) */
	const isReadInThen = (node: Node): boolean => {
		const { parent } = node
		if (!isPropertyAccessExpression(parent) || parent.name.text !== 'then' || !isCallExpression(parent.parent)) {
			return false
		}
		const [callback] = parent.parent.arguments
		const type = callback && checker.getTypeAtLocation(callback)
		const [signature] = type ? checker.getSignaturesOfType(type, SignatureKind.Call) : []
		return signature !== undefined && checker.getParameterType(signature, 0)?.flags === TypeFlags.Unknown
	}

	const isReadNext = (node: Node) => isParsedLater(node) || isReadInThen(node)

	/** T of a generic call becomes the type of the data, so look at what comes out of it: useState(JSON.parse(text)). */
	const isSafeResult = (call: Call): boolean =>
		isReadBySchema(call) || isPlain(resultOf(call), checker) || isSafe(call, true)

	const resultOf = (call: Call) => typeOf(call) ?? checker.getTypeAtLocation(call)

	const isGeneric = (call: Call) =>
		(checker.getResolvedSignature(call)?.getTarget()?.getTypeParameters().length ?? 0) > 0

	/** Nothing certain is expected: the type of the value itself decides. */
	const isOpen = (expected: Type | undefined): boolean =>
		expected === undefined ||
		expected.isTypeParameter() ||
		isLoose(expected, TypeFlags.Any, checker) ||
		(expected.isUnionType() && expected.getTypes().some(isOpen))

	return ({ node, kind, request }) => {
		if (kind === 'name') {
			return false
		}
		if (kind === 'parser') {
			return isArgument(node) && isSafeResult(node.parent)
		}
		// Text of a caller fits into Number(value), which takes any.
		return isSafe(node, request === null)
	}
}

function isArgument(node: Node): node is Argument {
	const { parent } = node
	return (isCallExpression(parent) || isNewExpression(parent)) && parent.expression !== node
}

function isFunctionValue(node: Node): boolean {
	return isArrowFunction(node) || isFunctionExpression(node)
}

function isAsked(node: Node, takesAny: boolean): boolean {
	const { parent } = node
	if (isBinaryExpression(parent)) {
		return isAskedBy(parent, node, takesAny)
	}
	if (isPrefixUnaryExpression(parent)) {
		return parent.operator === SyntaxKind.ExclamationToken
	}
	if (isConditionalExpression(parent)) {
		return parent.condition === node
	}
	if (isCallExpression(parent)) {
		return isIdentifier(parent.expression) && parent.expression.text === 'Boolean'
	}
	return ASKING.has(parent.kind)
}

function isAskedBy({ left, operatorToken }: BinaryExpression, node: Node, takesAny: boolean): boolean {
	if (COMPARISONS.has(operatorToken.kind)) {
		return true
	}
	if (left !== node) {
		return false
	}
	if (operatorToken.kind === SyntaxKind.EqualsToken) {
		return true
	}
	// any && b is any again, but text && b is only b or an empty text.
	return operatorToken.kind === SyntaxKind.AmpersandAmpersandToken && !takesAny
}

/** Where the value goes next, alone or as a part of something bigger: [value], { key: value }, () => value. */
function passedTo(node: Node): Node | null {
	const { parent } = node
	if (isReturnStatement(parent)) {
		return functionAround(parent)
	}
	if (isBinaryExpression(parent)) {
		return CHOOSING.has(parent.operatorToken.kind) ? parent : null
	}
	const whole = ENTRIES.has(parent.kind) ? parent.parent : parent
	return WRAPPING.has(whole.kind) ? whole : null
}

function functionAround(node: Node): Node | null {
	for (let { parent } = node; parent !== undefined; { parent } = parent) {
		if (isFunctionLikeDeclaration(parent)) {
			return isFunctionValue(parent) ? parent : null
		}
	}
	return null
}

/** Zod hands these to another schema: z.string().transform(text => JSON.parse(text)).pipe(schema) */
function isReadBySchema({ expression, parent }: Call): boolean {
	const next = isPropertyAccessExpression(parent) ? parent.name.text : ''
	const own = isPropertyAccessExpression(expression) ? expression.name.text : ''
	return next === 'pipe' || own === 'codec' || own === 'preprocess'
}
