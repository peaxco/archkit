import {
	isBindingElement,
	isElementAccessExpression,
	isPropertyAccessExpression,
	isTaggedTemplateExpression,
} from 'typescript/unstable/ast/is'
import { SymbolFlags } from 'typescript/unstable/sync'
import type { Symbol as TypeSymbol } from 'typescript/unstable/sync'

import { locate } from '../../lib/location.ts'
import { isDeclaredIn } from '../../lib/types.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Node, Type, TypedFile } from '../../lib/types.ts'

/** Where Drizzle declares what a connection and a transaction can do, and the findMany of db.query. */
const CONNECTION = /\/drizzle-orm\/.*\/(?:db|session|query-builders\/query)\.d\.c?ts$/
/** What Drizzle itself talks to. src/db could hand it out, and then it runs any SQL. */
const DRIVER = /\/node_modules\/(?:postgres|pg|@types\/pg|@neondatabase\/serverless|@electric-sql\/pglite)\//
/** The other methods of a driver open, close or describe a connection. */
const DRIVER_QUERIES = new Set(['begin', 'exec', 'file', 'query', 'reserve', 'sql', 'transaction', 'unsafe'])
const TRANSACTIONS = new Set(['begin', 'transaction', 'rollback', 'setTransaction'])
const TESTING = 'src/testing/'

/**
 * Only actions open transactions, and only models query. src/db holds the connection, and no queries: anybody may import
 * from there.
 */
export function checkDatabase(typed: TypedFile): Finding[] {
	const { file, lineOf } = typed
	if (file.startsWith(TESTING)) {
		return []
	}
	const location = locate(file)
	const folder = location.kind === 'domainFolder' ? location.folder : null
	return [...methodUses(typed), ...templates(typed)].flatMap(({ node, method }) => {
		const isTransaction = TRANSACTIONS.has(method)
		if (folder === (isTransaction ? 'actions' : 'models')) {
			return []
		}
		return [{ file, line: lineOf(node), ...(isTransaction ? TRANSACTION : query(method)) }]
	})
}

type Use = { readonly node: Node; readonly method: string }

/** db.execute and db['execute'], and a method that is taken out: const { execute } = db. */
function methodUses({ checker, nodes, typeOf }: TypedFile): Use[] {
	const members = nodes.flatMap(node => {
		if (isPropertyAccessExpression(node)) {
			return [node.name]
		}
		return isElementAccessExpression(node) ? [node.argumentExpression] : []
	})
	const bindings = nodes.filter(isBindingElement).flatMap(({ name }) => name ?? [])
	const symbols = [...checker.getSymbolAtLocation(members), ...bindings.map(name => methodOf(typeOf(name)))]
	return [...members, ...bindings].flatMap((node, index) => {
		const symbol = symbols[index]
		return symbol !== undefined && isQuery(symbol) ? [{ node, method: symbol.name }] : []
	})
}

/** The connection itself may be taken out of something, so only its methods count. */
function methodOf(type: Type | undefined): TypeSymbol | undefined {
	const symbol = type?.isObjectType() ? type.getSymbol() : undefined
	return symbol !== undefined && (symbol.flags & SymbolFlags.Method) !== 0 ? symbol : undefined
}

function isQuery(symbol: TypeSymbol): boolean {
	return isDeclaredIn(symbol, CONNECTION) || (DRIVER_QUERIES.has(symbol.name) && isDeclaredIn(symbol, DRIVER))
}

/** A driver often is a function that runs the SQL written after its name. Drizzle's sql`...` runs nothing by itself. */
function templates({ checker, nodes }: TypedFile): Use[] {
	const tags = nodes.filter(isTaggedTemplateExpression).map(({ tag }) => tag)
	const types = checker.getTypeAtLocation(tags)
	return tags.flatMap((tag, index) => {
		const symbol = types[index]?.getSymbol()
		return symbol !== undefined && isDeclaredIn(symbol, DRIVER) ? [{ node: tag, method: tag.getText() }] : []
	})
}

const TRANSACTION = {
	rule: 'layers/transaction-outside-actions',
	message: 'Only actions open transactions.',
	fix: 'Open it in the action and pass tx to each model function.',
}

function query(method: string): Pick<Finding, 'rule' | 'message' | 'fix'> {
	return {
		rule: 'layers/query-outside-models',
		message: `Only models/ query the database, and this uses "${method}" itself.`,
		fix: 'Write a function in models/ and call it from an action, which checks permission first.',
	}
}
