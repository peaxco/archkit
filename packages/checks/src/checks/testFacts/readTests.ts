import { walk } from '../../lib/ast.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'

type TestBlock = {
	readonly name: string
	readonly line: number
	/** Names of the checks it makes, such as toEqual. Checks inside helpers of the same file count too. */
	readonly matchers: readonly string[]
}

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
		tests.push({ name: title, line: parsed.lineAt(node.start), matchers: matchersIn(body, functions, new Set()) })
	})
	return tests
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

function matchersIn(root: Node, functions: Functions, seen: Set<string>): string[] {
	const found: string[] = []
	walk(root, node => {
		const matcher = matcherOf(node)
		if (matcher !== null) {
			found.push(matcher)
		}
		const helper = node.type === 'Identifier' && !seen.has(node.name) ? functions.get(node.name) : undefined
		if (node.type !== 'Identifier' || helper === undefined) {
			return
		}
		seen.add(node.name)
		found.push(...matchersIn(helper, functions, seen))
	})
	return found
}

function matcherOf(node: Node): string | null {
	if (node.type === 'CallExpression') {
		return assertOf(node.callee)
	}
	if (node.type === 'Identifier') {
		return THROWING_QUERIES.test(node.name) ? node.name : null
	}
	if (node.type !== 'MemberExpression' || node.property.type !== 'Identifier') {
		return null
	}
	return startsWithExpect(node.object) && node.property.name.startsWith('to') ? node.property.name : null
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

/** expect(x).toBe, expect(x).not.toBe, expect(x).resolves.toBe, expectTypeOf(x).toEqualTypeOf */
function startsWithExpect(node: Node): boolean {
	if (node.type === 'CallExpression') {
		return startsWithExpect(node.callee)
	}
	if (node.type === 'MemberExpression') {
		return startsWithExpect(node.object)
	}
	return node.type === 'Identifier' && ['expect', 'expectTypeOf'].includes(node.name)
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
