import { SyntaxKind } from 'typescript/ast'
import { isBinaryExpression, isPropertyAccessExpression } from 'typescript/ast/is'
import { SymbolFlags } from 'typescript/sync'

import { memberType } from '../../lib/types.ts'
import { notReachable } from '../../utils/notReachable.ts'
import type { ProjectKind } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Checker, Node, Type, TypedFile } from '../../lib/types.ts'

type GlobalRule = {
	/** Where it may be used: files, and folders with a slash at the end. */
	readonly homes: readonly string[]
	readonly find: (checker: Checker) => readonly (Type | undefined)[]
	readonly text: Pick<Finding, 'rule' | 'message' | 'fix'>
}

const ENVIRONMENT: GlobalRule = {
	homes: ['src/env.ts'],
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
	homes: [],
	text: {
		rule: 'layers/environment',
		message: "A library reads no environment variables: it can't know what the app that uses it calls them.",
		fix: 'Take the value as an argument. The app reads it in its own src/env.ts.',
	},
}

/** The server's variables may not get near the browser, so what the browser knows has a file of its own. */
const TWO_ENVIRONMENTS: GlobalRule = {
	...ENVIRONMENT,
	homes: ['src/env.ts', 'src/publicEnv.ts'],
	text: {
		rule: 'layers/environment',
		message: 'Environment variables are read only in src/env.ts, and those of the browser in src/publicEnv.ts.',
		fix: 'Add the variable to the schema there and use its typed value. Everybody can read what starts with WAKU_PUBLIC_.',
	},
}

export function environmentRule(kind: ProjectKind): GlobalRule {
	if (kind === 'waku') {
		return TWO_ENVIRONMENTS
	}
	return kind === 'library' ? NO_ENVIRONMENT : ENVIRONMENT
}

const SOCKET_STATES = new Set(['CLOSED', 'CLOSING', 'CONNECTING', 'OPEN'])

/** Outside src/lib/http they go around the base address, the cookies and ApiError, and their answers are any. */
const REQUESTS: GlobalRule = {
	homes: ['src/lib/http/'],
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

/** From the server, a call to another service also needs a time limit and may pass on only the headers it names. */
const WAKU_REQUESTS: GlobalRule = {
	...REQUESTS,
	homes: ['src/lib/http/', 'src/lib/upstream/'],
	text: {
		rule: 'layers/request-outside-http',
		message: 'Only src/lib/upstream talks to other services, and in the browser only src/lib/http.',
		fix: "On the server, call the service from the domain's upstream/ through src/lib/upstream. In the browser, call a server function, or an API through src/lib/http.",
	},
}

/** Each service has a client of its own there, which knows its address, its time limit and what it answers. */
const BACKEND_REQUESTS: GlobalRule = {
	...REQUESTS,
	homes: ['src/lib/', 'src/testing/'],
	text: {
		rule: 'layers/request-outside-lib',
		message: 'Only src/lib talks to other services.',
		fix: 'Write a client in src/lib/<service> with a time limit and a schema for the answer, make it in src/app/createServices.ts, and call it from the action.',
	},
}

/** One place sees that nothing is kept for ever, and that no answer made for one person is kept for all. */
const CACHES: GlobalRule = {
	homes: ['src/lib/upstream/'],
	find: checker => [typeOfGlobal(checker, 'caches')],
	text: {
		rule: 'layers/cache-outside-upstream',
		message: 'Only src/lib/upstream keeps answers in the cache.',
		fix: 'Call the service through src/lib/upstream and say there how long the answer may be kept.',
	},
}

function rulesFor(kind: ProjectKind): readonly GlobalRule[] {
	const environment = environmentRule(kind)
	switch (kind) {
		case 'backend':
			return [environment, BACKEND_REQUESTS]
		case 'frontend':
			return [environment, REQUESTS]
		case 'waku':
			return [environment, WAKU_REQUESTS, CACHES]
		case 'contracts':
		case 'library':
		case 'monorepo':
			return [environment]
		default:
			return notReachable(kind)
	}
}

/**
 * Things that exist everywhere, but belong in one place. They are known by their type, also under another name. The
 * compiler is asked for these few types once, because asking it about each type in the code takes seconds.
 */
export function watchGlobals(checker: Checker, kind: ProjectKind): (typed: TypedFile) => Finding[] {
	const rules = rulesFor(kind).map(rule => ({ ...rule, usesIn: findUses(checker, rule) }))
	return typed =>
		rules
			.filter(({ homes }) => !homes.some(home => typed.file.startsWith(home)))
			.flatMap(({ usesIn, text }) =>
				usesIn(typed).map(node => ({ ...text, file: typed.file, line: typed.lineOf(node) })),
			)
}

type Uses = (typed: TypedFile) => readonly Node[]

/** Where a file itself talks to another service, or to a server. */
export function findRequests(checker: Checker): Uses {
	return findUses(checker, REQUESTS)
}

function findUses(checker: Checker, { find }: GlobalRule): Uses {
	const ids = new Set(find(checker).flatMap(type => type?.id ?? []))
	return ({ nodes, typeOf }) => nodes.filter(node => ids.has(typeOf(node)?.id ?? -1) && !isQuestion(node))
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
