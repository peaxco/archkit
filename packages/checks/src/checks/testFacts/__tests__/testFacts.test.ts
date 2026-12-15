import { expect, it } from 'vitest'

import { BACKEND, createProject, FRONTEND, summary } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { listTests, testFacts } from '../testFacts.ts'

const HEAD = "import { expect, it, vi } from 'vitest'\nimport { add } from '../add.ts'\n"
const TEST = 'src/utils/__tests__/add.test.ts'

const facts = (config: object, files: Readonly<Record<string, string>>) =>
	summary(testFacts(createProject(config, files)))
const inTest = (code: string) => facts(FRONTEND, { 'src/utils/add.ts': '', [TEST]: `${HEAD}${code}` })

it.each([
	['a check', "it('a', () => { expect(add(1)).not.toBe(1) })"],
	['a check in a helper of the file', "const check = () => expect(add(1)).toBe(1)\nit('a', () => { check() })"],
	['a check that waits', "it('a', async () => { await expect(add(1)).resolves.toBe(1) })"],
	['a query that throws', "it('a', async () => { await screen.findByText('a') })"],
	['a check of types', "it('a', () => { expectTypeOf(add).not.toBeAny() })"],
	['assert', "it('a', () => { assert(add(1) === 2) })"],
	['a method of assert', "it('a', () => { assert.equal(add(1), 2) })"],
	['a type that must fit', "it('a', () => { assertType<number>(add(1)) })"],
	['a property that answers yes or no', "it('a', () => { fc.assert(fc.property(x, n => add(n) > n)) })"],
	['a property', "test.prop([x])('a', x => { expect(add(x)).toBe(x) })"],
])('accepts %s', (_name, code) => {
	expect(inTest(code)).toEqual(['passed'])
})

it.each([
	['no check', "it('a', () => { add(1) })", 'no-assertion', 3],
	['only a name that looks like a check', "it('a', () => { add.assert(1) })", 'no-assertion', 3],
	['no check in one of a table', "it.each([1])('a', n => { add(n) })", 'no-assertion', 3],
	['only a snapshot', "it('a', () => { expect(add(1)).toMatchInlineSnapshot('1') })", 'snapshot-only', 3],
	['our own code replaced', "vi.mock('../add.ts')\nit('a', () => { expect(add(1)).toBe(1) })", 'fakes-own-code', 3],
])('reports %s', (_name, code, rule, line) => {
	expect(inTest(code)).toEqual([`tests/${rule} ${TEST}:${line}`])
})

it('accepts a fake of another package', () => {
	expect(inTest("vi.mock('stripe')\nit('a', () => { expect(add(1)).toBe(1) })")).toEqual(['passed'])
})

it('reports a test that uses nothing of ours', () => {
	const code = "import { expect, it } from 'vitest'\nit('adds', () => { expect(1 + 1).toBe(2) })"
	expect(facts(FRONTEND, { [TEST]: code })).toEqual([`tests/tests-nothing-of-ours ${TEST}:1`])
})

const USER = 'src/domains/user'
const ACTIONS = {
	[`${USER}/actions/disableUser.ts`]: "import { endSession } from './endSession.ts'",
	[`${USER}/actions/endSession.ts`]: '',
}

it('reports only the action whose refusal nobody tests, also when a tested action calls it', () => {
	const test = [
		"import { disableUser } from '../disableUser.ts'",
		"it('a', () => expect(disableUser()).rejects.toMatchObject({ code: 'FORBIDDEN' }))",
	].join('\n')
	const files = { ...ACTIONS, [`${USER}/actions/__tests__/disableUser.test.ts`]: test }
	expect(facts(BACKEND, files)).toEqual([`tests/no-refusal ${USER}/actions/endSession.ts:1`])
})

it('counts a refusal that is tested through HTTP', () => {
	const files = {
		[`${USER}/actions/disableUser.ts`]: '',
		[`${USER}/routes/disableUser/index.ts`]: "import { disableUser } from '../../actions/disableUser.ts'",
		[`${USER}/routes/disableUser/__tests__/a.test.ts`]: [
			"import { createTestApp } from '#src/testing/createTestApp.ts'",
			"it('a', () => { expect(createTestApp().status).toBe(403) })",
		].join('\n'),
	}
	expect(facts(BACKEND, files)).toEqual(['passed'])
})

it('lists every test and says which files changed', () => {
	const old = "it('old', () => {})\nit.each([1])('table', () => {})"
	const { project, git, write } = createRepository(FRONTEND, { [TEST]: old, 'src/utils/__tests__/b.test.ts': old })
	git('switch', '-qc', 'feat/x')
	write(TEST, "it('new', () => {})")
	expect(listTests(project)).toEqual([
		{ file: TEST, change: 'changed', tests: [{ name: 'new', line: 1 }] },
		{
			file: 'src/utils/__tests__/b.test.ts',
			change: 'unchanged',
			tests: [
				{ name: 'old', line: 1 },
				{ name: 'table', line: 2 },
			],
		},
	])
})

it('counts tests only, not the blocks around them', () => {
	const code = [
		"test.describe('group', () => {",
		'	test.beforeEach(async () => {})',
		"	test('a', async () => { await test.step('part', async () => {}) })",
		"	it.each`x`('b', () => {})",
		"	test.only('c', () => {})",
		'})',
	].join('\n')
	const { project } = createRepository(FRONTEND, { [TEST]: code })
	expect(listTests(project).flatMap(({ tests }) => tests.map(({ name }) => name))).toEqual(['a', 'b', 'c'])
})

it('says when fallow could not run', () => {
	const files = { 'src/utils/add.ts': '', [TEST]: `${HEAD}it('a', () => { expect(add(1)).toBe(1) })` }
	expect(facts(FRONTEND, { ...files, '.fallowrc.json': '{ broken' })).toEqual(['tests/fallow-failed .:1'])
})

it('passes on that a change removed a test', () => {
	const one = `it('adds', () => { expect(add(1)).toBe(1) })\n`
	const { project, git, write } = createRepository(FRONTEND, {
		'package.json': '{"name":"a","type":"module","devDependencies":{"vitest":"5"}}',
		'src/utils/add.ts': 'export const add = (n: number) => n\n',
		[TEST]: `${HEAD}${one}it('adds two', () => { expect(add(2)).toBe(2) })\n`,
	})
	git('switch', '-qc', 'feat/x')
	write(TEST, `${HEAD}${one}`)
	expect(summary(testFacts(project))).toEqual([expect.stringContaining(`fallow/weakened-tests ${TEST}`)])
})
