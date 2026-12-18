import { expect, it } from 'vitest'

import { BACKEND, createProject, summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const A = 'src/app/a.ts'
const B = 'src/app/b.ts'
const ESCAPE = "(text: string) => text.replace(/[.*+?^()|]/g, '-').toLowerCase()"

const check = (a: string, b: string, other: Record<string, string> = {}) =>
	summary(structure(createProject(BACKEND, { [A]: a, [B]: b, ...other })))

const REPORTED = [`structure/repeated-code ${B}:1`]

it.each([
	['a function', `const escape = ${ESCAPE}`, `const escape = ${ESCAPE}`],
	[
		'a declared function',
		'function add(a, b) { return Number(a) + Number(b) }',
		'export function add(a, b) { return Number(a) + Number(b) }',
	],
	[
		'comments, spaces and line breaks aside',
		'const headers = { "cache-control": "no-store", vary: "cookie" }',
		'const headers = {\n\t// Not for others.\n\t"cache-control": "no-store",\n\tvary: /* too */ "cookie" }',
	],
	[
		'a type under another name',
		'type Token = { symbol: string; decimals: number; address: string }',
		'export interface Coin { symbol: string; decimals: number; address: string }',
	],
	[
		'a type that is no object',
		'type FetchLike = (url: string, init?: RequestInit) => Promise<Response>',
		'type Fetch = (url: string, init?: RequestInit) => Promise<Response>',
	],
	[
		'a long function that calls itself, under another name',
		'const count = (n: number): number => n <= 0 ? 0 : Math.max(Math.abs(n), Math.round(n), Math.trunc(n)) + count(n - 1)',
		'const tally = (n: number): number => n <= 0 ? 0 : Math.max(Math.abs(n), Math.round(n), Math.trunc(n)) + tally(n - 1)',
	],
])('reports %s', (_name, a, b) => {
	expect(check(a, b)).toEqual(REPORTED)
})

it('looks at what the code uses of its own file', () => {
	const reads = (schema: string) =>
		`const schema = ${schema}\nconst inner = { schema }\nconst read = (text: string) => inner.schema.parse(JSON.parse(text))`
	expect(check(reads('z.string()'), reads('z.string()'))).toEqual([`structure/repeated-code ${B}:3`])
	expect(check(reads('z.string()'), reads('z.number()'))).toEqual(['passed'])
})

it('looks at where the rest of what it uses comes from', () => {
	const reads = (module: string) =>
		`import { itemSchema } from '${module}'\nconst parse = (body: unknown) => itemSchema.array().readonly().parse(body)`
	expect(check(reads('@/lib/a/index.ts'), reads('../lib/a/index.ts'))).toEqual([`structure/repeated-code ${B}:2`])
	expect(check(reads('@/lib/a/index.ts'), reads('@/lib/b/index.ts'))).toEqual(['passed'])
	expect(check(reads('zod'), reads('yup'))).toEqual(['passed'])
})

it.each([
	['a text', "', '", "','"],
	['a text with more in it', '`$' + '{parts} : `', '`$' + '{parts}: `'],
	['a regular expression', '/ , /', '/,/'],
])('takes a space inside %s for a difference', (_name, one, other) => {
	const joins = (separator: string) => `const join = (parts: string[]) => parts.toSorted().concat(read(${separator}))`
	expect(check(joins(one), joins(one))).toEqual(REPORTED)
	expect(check(joins(one), joins(other))).toEqual(['passed'])
})

it('reports each copy once, and names the first', () => {
	const third = { 'src/app/c.ts': `const escape = ${ESCAPE}` }
	expect(check(`const escape = ${ESCAPE}`, `const escape = ${ESCAPE}`, third)).toEqual([
		...REPORTED,
		'structure/repeated-code src/app/c.ts:1',
	])
})

it.each([
	['short code', 'const sleep = () => 1', 'const sleep = () => 1'],
	[
		'a short function under another name',
		'const sameAddress = (a: string, b: string) => a === b',
		'const sameSymbol = (a: string, b: string) => a === b',
	],
	['a long text', `const A = '${'x'.repeat(60)}'`, `const A = '${'x'.repeat(60)}'`],
	[
		'what new makes',
		'const seen = new Map<string, Map<string, number[]>>([])',
		'const seen = new Map<string, Map<string, number[]>>([])',
	],
	[
		'equal values with different names',
		'const A = ["first", "second", "third", "fourth"]',
		'const B = ["first", "second", "third", "fourth"]',
	],
	[
		'the arguments of two functions',
		'type Input = { services: Services; userAddress: Address }',
		'type Input = { services: Services; userAddress: Address }',
	],
	[
		'the props of two components',
		'type AProps = { label: string; value: string; help: string }',
		'type BProps = { label: string; value: string; help: string }',
	],
])('accepts %s', (_name, a, b) => {
	expect(check(a, b)).toEqual(['passed'])
})

it('leaves a test that writes out what the app has alone, and code that a file repeats in itself', () => {
	const code = `const escape = ${ESCAPE}`
	expect(check(code, '', { 'src/app/__tests__/a.test.ts': code })).toEqual(['passed'])
	expect(check(`${code}\nconst other = ${ESCAPE}`, '')).toEqual(['passed'])
})

it('reports code that two tests repeat, and where it can go', () => {
	const headers = "const headers = { 'x-api-key': API_KEY, 'content-type': 'application/json' }"
	const files = { 'src/app/__tests__/a.test.ts': headers, 'src/app/__tests__/b.test.ts': headers }
	const result = structure(createProject(BACKEND, files))
	expect(summary(result)).toEqual(['structure/repeated-code src/app/__tests__/b.test.ts:1'])
	expect(result).toMatchObject({ findings: [{ fix: expect.stringContaining('__tests__/support/') }] })
})

it('reports a copied schema as that, and not a second time', () => {
	const schema = 'export const tokenSchema = z.object({ symbol: z.string(), decimals: z.number() })'
	const files = {
		'src/domains/a/index.ts': '',
		'src/domains/b/index.ts': '',
		'src/domains/a/schemas/tokenSchema.ts': schema,
		'src/domains/b/schemas/tokenSchema.ts': schema,
	}
	expect(check('', '', files)).toEqual(['structure/copied-schema src/domains/b/schemas/tokenSchema.ts:1'])
})
