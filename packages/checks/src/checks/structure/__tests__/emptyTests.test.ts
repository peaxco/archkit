import { expect, it } from 'vitest'

import { createProject, FRONTEND, summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const TEST = 'src/utils/__tests__/add.test.ts'
const HEAD = "import { describe, expect, it, vi } from 'vitest'\nimport { add } from '../add.ts'\n"
const REAL = "it('adds', () => { expect(add(1)).toBe(2) })"

const check = (code: string, file = TEST) =>
	summary(
		structure(createProject(FRONTEND, { 'src/utils/index.ts': '', 'src/utils/add.ts': '', [file]: code })),
	).filter(line => /fakes-own-code|checks-a-constant|always-skipped|passed/.test(line))
const inTest = (code: string) => check(`${HEAD}${code}`)

it.each([
	['a relative path', "vi.mock('../add.ts')"],
	['the alias', "vi.mock('@/utils/add.ts', () => ({ add: vi.fn() }))"],
	['import()', "vi.mock(import('../add.ts'), () => ({ add: vi.fn() }))"],
	['doMock', "vi.doMock('../add.ts')"],
	['some of it', "vi.mock('../add.ts', async original => ({ ...(await original()), add: vi.fn() }))"],
])('reports our own code replaced by %s', (_name, code) => {
	expect(inTest(`${code}\n${REAL}`)).toEqual([`structure/fakes-own-code ${TEST}:3`])
})

it('reports our own code replaced by a helper of tests', () => {
	const helper = 'src/testing/fakeAdd.ts'
	expect(check("import { vi } from 'vitest'\n\nvi.mock('@/utils/add.ts')", helper)).toEqual([
		`structure/fakes-own-code ${helper}:3`,
	])
})

it.each([
	['another package', "vi.mock('stripe')"],
	['another package by import()', "vi.mock(import('stripe'))"],
	['our own code that is only watched', "vi.mock('../add.ts', { spy: true })"],
	['a function that the test passes in', 'const save = vi.fn()'],
	['the network', "vi.spyOn(globalThis, 'fetch')"],
])('accepts a fake of %s', (_name, code) => {
	expect(inTest(`${code}\n${REAL}`)).toEqual(['passed'])
})

it.each([
	['true', 'expect(true).toBe(true)'],
	['true, after running the code', 'add(1); expect(true).toBe(true)'],
	['true as const', 'expect(true as const).toBe(true)'],
	['a number below zero', 'expect(-1).toBeLessThan(0)'],
	['a list and an object', "expect([1, 'a']).toHaveLength(2); expect({ a: 1 }).not.toBeNull()"],
	['a text without a value in it', 'expect(`a`).toBe("a")'],
	['undefined', 'expect(undefined).toBeUndefined()'],
	['assert', 'assert(true)'],
	['true with soft', 'expect.soft(true).toBe(true)'],
])('reports a test that only checks %s', (_name, code) => {
	expect(inTest(`it('adds', () => { ${code} })`)).toEqual([`structure/checks-a-constant ${TEST}:3`])
})

it.each([
	['one real check beside a constant', 'expect(true).toBe(true); expect(add(1)).toBe(2)'],
	['a constant compared with our value', 'expect(2).toBe(add(1))'],
	['assert with our value second', 'assert.equal(2, add(1))'],
	['soft', 'expect.soft(add(1)).toBe(2)'],
	['poll', 'await expect.poll(() => add(1)).toBe(2)'],
	['a promise', 'await expect(add(1)).resolves.toBe(2)'],
	['a value in a list', 'expect([add(1)]).toEqual([2])'],
	['a value in an object', 'expect({ a: add(1) }).toEqual({ a: 2 })'],
	['a text with a value in it', `expect(\`\${add(1)}\`).toBe("2")`],
	['a check in a helper', 'same()'],
	['a type', 'expectTypeOf<number>().toBeNumber()'],
	['a property', 'fc.assert(fc.property(x, n => add(n) > n))'],
	['a query that throws', "await screen.findByText('a'); expect(true).toBe(true)"],
	// fallow reports it as a test without a check.
	['nothing', 'add(1)'],
])('accepts %s', (_name, code) => {
	expect(inTest(`const same = () => expect(add(1)).toBe(2)\nit('adds', async () => { ${code} })`)).toEqual(['passed'])
})

it.each([
	["it.skipIf(true)('adds', () => { expect(add(1)).toBe(2) })"],
	["it.runIf(false)('adds', () => { expect(add(1)).toBe(2) })"],
	[`describe.skipIf(true)('all', () => { ${REAL} })`],
	["it.concurrent.skipIf(true)('adds', () => { expect(add(1)).toBe(2) })"],
])('reports what never runs: %s', code => {
	expect(inTest(code)).toEqual([`structure/always-skipped ${TEST}:3`])
})

it.each([
	["it.skipIf(false)('adds', () => { expect(add(1)).toBe(2) })"],
	["it.skipIf(!HAS_DOCKER)('adds', () => { expect(add(1)).toBe(2) })"],
	["it.runIf(HAS_DOCKER)('adds', () => { expect(add(1)).toBe(2) })"],
	[`const rows = list.skipIf(true)\n${REAL}`],
])('accepts what runs somewhere: %s', code => {
	expect(inTest(code)).toEqual(['passed'])
})
