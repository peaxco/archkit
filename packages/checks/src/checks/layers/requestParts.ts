import {
	isElementAccessExpression,
	isIdentifier,
	isPropertyAccessExpression,
	isStringLiteral,
} from 'typescript/unstable/ast/is'
import type { CallExpression } from 'typescript/unstable/ast'
import type { Symbol as TypeSymbol } from 'typescript/unstable/sync'

import { isDeclaredIn } from '../../lib/types.ts'
import type { Node, TypedFile } from '../../lib/types.ts'

const HONO_REQUEST = /\/hono\/.*\/request\.d\.c?ts$/
const HONO_COOKIES = /\/hono\/.*\/cookie\/index\.d\.c?ts$/

/** Functions of Hono that give a part of the request, and how validate() calls that part. */
const FUNCTIONS = new Map([
	['param', { part: 'param', declared: HONO_REQUEST }],
	['query', { part: 'query', declared: HONO_REQUEST }],
	['queries', { part: 'query', declared: HONO_REQUEST }],
	['header', { part: 'header', declared: HONO_REQUEST }],
	['parseBody', { part: 'form', declared: HONO_REQUEST }],
	['getCookie', { part: 'cookie', declared: HONO_COOKIES }],
	['getSignedCookie', { part: 'cookie', declared: HONO_COOKIES }],
])

/** In a backend, these lists hold what a caller sent. They are read entry by entry, or made into an object. */
const LISTS = new Map([
	['URLSearchParams', 'query'],
	['FormData', 'form'],
])
const READS = new Set(['entries', 'get', 'getAll', 'values'])

/** The part of a request that this call reads, or null. The json() of a request is unknown by itself. */
export function requestPart(call: CallExpression, { typeOf }: TypedFile): string | null {
	const { expression } = call
	const name = nameOf(expression)
	const known = FUNCTIONS.get(name)
	if (known !== undefined) {
		return isDeclaredIn(typeOf(expression)?.getSymbol(), known.declared) ? known.part : null
	}
	if (name === 'fromEntries') {
		return listOf(typeOf(call.arguments[0] ?? call)?.getSymbol())
	}
	if (!READS.has(name)) {
		return null
	}
	if (isRawHeaders(expression)) {
		return 'header'
	}
	return listOf(typeOf(expression)?.getSymbol()?.getParent())
}

function listOf(symbol: TypeSymbol | undefined): string | null {
	return LISTS.get(symbol?.name.replace(/^_/, '') ?? '') ?? null
}

/** c.req.raw.headers.get(...). The headers of another answer, such as one of fetch, are none of a caller's. */
function isRawHeaders(callee: Node): boolean {
	if (!isPropertyAccessExpression(callee) || nameOf(callee.expression) !== 'headers') {
		return false
	}
	const headers = callee.expression
	return isPropertyAccessExpression(headers) && nameOf(headers.expression) === 'raw'
}

function nameOf(node: Node): string {
	if (isIdentifier(node)) {
		return node.text
	}
	if (isPropertyAccessExpression(node)) {
		return node.name.text
	}
	const key = isElementAccessExpression(node) ? node.argumentExpression : undefined
	return key !== undefined && isStringLiteral(key) ? key.text : ''
}
