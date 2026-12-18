import { walk, withoutType } from '../../lib/ast.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'

type TestBlock = {
	readonly name: string
	readonly line: number
	/** Names of the checks it makes, such as toEqual. Checks inside helpers of the same file count too. */
	readonly matchers: readonly string[]
	/** expect(true).toBe(true): all its checks are on values written out in the test, so they say nothing about our code. */
	readonly checks: 'something' | 'onlyConstants' | 'nothing'
}

/** One check, and whether both sides of it are written out in the test. */
type Check = { readonly matcher: string; readonly on: 'constant' | 'result' }

type Functions = ReadonlyMap<string, Node>

const TEST_NAMES = new Set(['it', 'test'])
/** test.describe, test.step and test.beforeEach take a function too, but aren't tests. */
const MODIFIERS = new Set([
	'concurrent',
	'each',
	'fail',
	'fails',
	'fixme',
	'for',
	'only',
	'prop',
	'runIf',
	'sequential',
	'skip',
	'skipIf',
])
const CHECKS = new Set(['assert', 'assertType'])
const THROWING_QUERIES = /^(get|find)(All)?By/

export function readTests(parsed: ParsedFile): TestBlock[] {
	const functions = localFunctions(parsed.program)
	const tests: TestBlock[] = []
	walk(parsed.program, node => {
		if (node.type !== 'CallExpression' || baseName(node.callee) === null) {
			return
		}
		const [name, ...rest] = node.arguments
		const body = rest.findLast(isFunction)
		if (name === undefined || body === undefined) {
			return
		}
		const title = 'value' in name && typeof name.value === 'string' ? name.value : '(no fixed name)'
		const checks = checksIn(body, functions, new Set())
		tests.push({
			name: title,
			line: parsed.lineAt(node.start),
			matchers: checks.map(({ matcher }) => matcher),
			checks: kindOf(checks),
		})
	})
	return tests
}

function kindOf(checks: readonly Check[]): TestBlock['checks'] {
	if (checks.length === 0) {
		return 'nothing'
	}
	return checks.every(({ on }) => on === 'constant') ? 'onlyConstants' : 'something'
}

/** it(...), it.only(...), it.each([...])(...) and test.prop([...])(...) all start with it or test. */
function baseName(node: Node): string | null {
	if (node.type === 'Identifier') {
		return TEST_NAMES.has(node.name) ? node.name : null
	}
	if (node.type === 'CallExpression') {
		return baseName(node.callee)
	}
	if (node.type === 'TaggedTemplateExpression') {
		return baseName(node.tag)
	}
	if (node.type !== 'MemberExpression' || node.property.type !== 'Identifier') {
		return null
	}
	return MODIFIERS.has(node.property.name) ? baseName(node.object) : null
}

function checksIn(root: Node, functions: Functions, seen: Set<string>): Check[] {
	const found: Check[] = []
	/** The matchers that compare with something of ours: the toBe of expect(2).toBe(add(1)). */
	const compared = new Set<Node>()
	walk(root, node => {
		if (node.type === 'CallExpression' && !node.arguments.every(isWrittenOut)) {
			compared.add(node.callee)
		}
		const check = checkOf(node, compared)
		if (check !== null) {
			found.push(check)
		}
		const helper = node.type === 'Identifier' && !seen.has(node.name) ? functions.get(node.name) : undefined
		if (node.type !== 'Identifier' || helper === undefined) {
			return
		}
		seen.add(node.name)
		found.push(...checksIn(helper, functions, seen))
	})
	return found
}

function checkOf(node: Node, compared: ReadonlySet<Node>): Check | null {
	if (node.type === 'Identifier') {
		return THROWING_QUERIES.test(node.name) ? { matcher: node.name, on: 'result' } : null
	}
	if (node.type === 'CallExpression') {
		const matcher = assertOf(node.callee)
		return matcher === null ? null : { matcher, on: compared.has(node.callee) ? 'result' : 'constant' }
	}
	const matcher = matcherOf(node)
	return matcher === null ? null : { matcher: matcher.name, on: compared.has(node) ? 'result' : matcher.on }
}

/** The toBe of expect(x).toBe, and what its x is. */
function matcherOf(node: Node): { readonly name: string; readonly on: Check['on'] } | null {
	if (node.type !== 'MemberExpression' || node.property.type !== 'Identifier') {
		return null
	}
	const { name } = node.property
	const start = name.startsWith('to') ? expectCall(node.object) : null
	if (start === null) {
		return null
	}
	return { name, on: start.subject !== undefined && isWrittenOut(start.subject) ? 'constant' : 'result' }
}

/** true, 'a', -1, null, undefined, [1, 2] and { a: 1 } */
function isWrittenOut(node: Node): boolean {
	const plain = withoutType(node)
	if (plain.type === 'UnaryExpression') {
		return isWrittenOut(plain.argument)
	}
	if (plain.type === 'ArrayExpression') {
		return plain.elements.every(element => element === null || isWrittenOut(element))
	}
	if (plain.type === 'ObjectExpression') {
		return plain.properties.every(property => property.type === 'Property' && isWrittenOut(property.value))
	}
	return (
		plain.type === 'Literal' ||
		(plain.type === 'Identifier' && plain.name === 'undefined') ||
		(plain.type === 'TemplateLiteral' && plain.expressions.length === 0)
	)
}

/** assert(x), assert.equal(x, y) and assertType<T>(x) of Vitest, and fc.assert(property) of fast-check. */
function assertOf(callee: Node): string | null {
	if (callee.type === 'Identifier') {
		return CHECKS.has(callee.name) ? callee.name : null
	}
	if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier') {
		return null
	}
	const { object, property } = callee
	const isCheck =
		object.type === 'Identifier' && (object.name === 'assert' || `${object.name}.${property.name}` === 'fc.assert')
	return isCheck ? `assert.${property.name}` : null
}

/** The expect(x) that expect(x).toBe, expect.soft(x).not.toBe and expectTypeOf(x).resolves.toEqualTypeOf start with. */
function expectCall(node: Node): { readonly subject: Node | undefined } | null {
	if (node.type === 'MemberExpression') {
		return expectCall(node.object)
	}
	if (node.type !== 'CallExpression') {
		return null
	}
	const start = node.callee.type === 'MemberExpression' ? node.callee.object : node.callee
	const isExpect = start.type === 'Identifier' && ['expect', 'expectTypeOf'].includes(start.name)
	return isExpect ? { subject: node.arguments[0] } : expectCall(node.callee)
}

function localFunctions(program: Node): Functions {
	const functions = new Map<string, Node>()
	walk(program, node => {
		if (node.type === 'FunctionDeclaration' && node.id !== null) {
			functions.set(node.id.name, node)
		}
		if (node.type !== 'VariableDeclarator' || node.id.type !== 'Identifier' || node.init === null) {
			return
		}
		if (isFunction(node.init)) {
			functions.set(node.id.name, node.init)
		}
	})
	return functions
}

function isFunction(node: Node): boolean {
	return node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression'
}
