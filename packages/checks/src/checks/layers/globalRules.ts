import { SyntaxKind } from 'typescript/ast'
import { isBinaryExpression, isPropertyAccessExpression } from 'typescript/ast/is'
import { SymbolFlags } from 'typescript/sync'

import { memberType } from '../../lib/types.ts'
import type { ProjectKind } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Checker, Node, Type, TypedFile } from '../../lib/types.ts'

type GlobalRule = {
	/** Where it may be used, or null for nowhere. */
	readonly home: string | null
	readonly find: (checker: Checker) => readonly (Type | undefined)[]
	readonly text: Pick<Finding, 'rule' | 'message' | 'fix'>
}

const ENVIRONMENT: GlobalRule = {
	home: 'src/env.ts',
	find: checker => {
		const node = checker.resolveName('NodeJS', SymbolFlags.Namespace)
		const processEnv = node && checker.getMemberInModuleExports(node, 'ProcessEnv')
		const metaEnv = checker.resolveName('ImportMetaEnv', SymbolFlags.Interface)
		return [processEnv, metaEnv].map(symbol => symbol && checker.getDeclaredTypeOfSymbol(symbol))
	},
	text: {
		rule: 'layers/environment',
		message: 'Environment variables are read only in src/env.ts.',
		fix: 'Add the variable to the schema in src/env.ts and use its typed value.',
	},
}

/** Who uses a library decides what it gets, and may have no environment at all. */
const NO_ENVIRONMENT: GlobalRule = {
	...ENVIRONMENT,
	home: null,
	text: {
		rule: 'layers/environment',
		message: "A library reads no environment variables: it can't know what the app that uses it calls them.",
		fix: 'Take the value as an argument. The app reads it in its own src/env.ts.',
	},
}

export function environmentRule(kind: ProjectKind): GlobalRule {
	return kind === 'library' ? NO_ENVIRONMENT : ENVIRONMENT
}

const SOCKET_STATES = new Set(['CLOSED', 'CLOSING', 'CONNECTING', 'OPEN'])

/** Outside src/lib/http they go around the base address, the cookies and ApiError, and their answers are any. */
const REQUESTS: GlobalRule = {
	home: 'src/lib/http/',
	find: checker => [
		...['fetch', 'XMLHttpRequest', 'EventSource', 'WebSocket'].map(name => typeOfGlobal(checker, name)),
		// Another type than the plain fetch: it is the one of Window and the one of globalThis at once.
		memberType(typeOfGlobal(checker, 'window'), 'fetch', checker),
		memberType(typeOfGlobal(checker, 'navigator'), 'sendBeacon', checker),
	],
	text: {
		rule: 'layers/request-outside-http',
		message: 'Only src/lib/http talks to a server.',
		fix: 'Call request() from src/lib/http. A WebSocket or EventSource gets a function of its own there. Parse what comes back with a Zod schema.',
	},
}

/**
 * Things that exist everywhere, but belong in one place. They are known by their type, also under another name. The
 * compiler is asked for these few types once, because asking it about each type in the code takes seconds.
 */
export function watchGlobals(checker: Checker, kind: ProjectKind): (typed: TypedFile) => Finding[] {
	const rules = [environmentRule(kind), ...(kind === 'frontend' ? [REQUESTS] : [])].map(rule => ({
		...rule,
		ids: new Set(rule.find(checker).flatMap(type => type?.id ?? [])),
	}))
	return ({ file, nodes, typeOf, lineOf }) =>
		rules
			.filter(({ home }) => home === null || !file.startsWith(home))
			.flatMap(({ ids, text }) =>
				nodes
					.filter(node => ids.has(typeOf(node)?.id ?? -1) && !isQuestion(node))
					.map(node => ({ ...text, file, line: lineOf(node) })),
			)
}

/** socket.readyState === WebSocket.OPEN, and socket instanceof WebSocket. Neither of them opens a connection. */
function isQuestion(node: Node): boolean {
	const { parent } = node
	if (isPropertyAccessExpression(parent)) {
		return parent.expression === node && SOCKET_STATES.has(parent.name.text)
	}
	return isBinaryExpression(parent) && parent.operatorToken.kind === SyntaxKind.InstanceOfKeyword
}

function typeOfGlobal(checker: Checker, name: string): Type | undefined {
	const symbol = checker.resolveName(name, SymbolFlags.Value)
	return symbol && checker.getTypeOfSymbol(symbol)
}
