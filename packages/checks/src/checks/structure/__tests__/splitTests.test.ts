import { expect, it } from 'vitest'

import { BACKEND, createProject, summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const uses = (...files: readonly string[]) => files.map(file => `import { x } from '${file}'`).join('\n')

const check = (tests: Readonly<Record<string, string>>) =>
	structure(
		createProject(BACKEND, {
			'src/app/price.ts': '',
			'src/app/tax.ts': '',
			'src/app/constants.ts': '',
			'src/domains/pay/utils/fees.ts': '',
			'src/domains/pay/utils/index.ts': '',
			...Object.fromEntries(Object.entries(tests).map(([name, code]) => [`src/app/__tests__/${name}`, code])),
		}),
	)

it('reports test files about one file, and says where they go', () => {
	const result = check({
		'addTax.test.ts': uses('../price.ts'),
		'round.test.ts': uses('../price.ts', '../constants.ts', './support/a.ts', '@/utils/index.ts'),
	})
	expect(summary(result)).toEqual(['structure/split-tests src/app/__tests__/addTax.test.ts:1'])
	expect(result).toMatchObject({
		findings: [
			{
				message: 'This and round.test.ts both test src/app/price.ts, and fit in one file.',
				fix: 'Merge them into src/app/__tests__/price.test.ts.',
			},
		],
	})
})

it.each([
	[
		'a property test beside the others',
		{ 'price.test.ts': uses('../price.ts'), 'a.prop.test.ts': uses('../price.ts') },
	],
	['a live test beside the others', { 'price.test.ts': uses('../price.ts'), 'a.live.test.ts': uses('../price.ts') }],
	['a test named after another file', { 'price.test.ts': uses('../price.ts'), 'tax.test.ts': uses('../price.ts') }],
	['a test of two files', { 'price.test.ts': uses('../price.ts'), 'both.test.ts': uses('../price.ts', '../tax.ts') }],
	['tests that use no file of the folder', { 'a.test.ts': uses('@/x/index.ts'), 'b.test.ts': uses('@/x/index.ts') }],
	['tests that share an index.ts', { 'a.test.ts': uses('../index.ts'), 'b.test.ts': uses('../index.ts') }],
	[
		'a test named after a file of another folder',
		{ 'price.test.ts': uses('../price.ts'), 'fees.test.ts': uses('../price.ts') },
	],
	[
		'tests of a whole folder that read one file deeper down',
		{ 'a.test.ts': uses('../schemas/b.ts'), 'b.test.ts': uses('../schemas/b.ts') },
	],
	[
		'a test that replaces a module',
		{ 'price.test.ts': uses('../price.ts'), 'a.test.ts': `${uses('../price.ts')}\nvi.mock('../rates.ts')` },
	],
	[
		'a test with an environment of its own',
		{ 'price.test.ts': uses('../price.ts'), 'a.test.ts': `// @vitest-environment node\n${uses('../price.ts')}` },
	],
	[
		'a test that only needs a type',
		{ 'price.test.ts': uses('../price.ts'), 'a.test.ts': "import type { X } from '../price.ts'" },
	],
])('accepts %s', (_name, tests) => {
	expect(summary(check(tests))).toEqual(['passed'])
})

it('reports tests that replace the same module', () => {
	const code = `${uses('../price.ts')}\nvi.mock('../rates.ts')`
	expect(summary(check({ 'a.test.ts': code, 'b.test.ts': code }))).toEqual([
		'structure/split-tests src/app/__tests__/a.test.ts:1',
	])
})

it('accepts tests that are too long for one file', () => {
	const long = (lines: number) => `${uses('../price.ts')}\n${'\n'.repeat(lines - 2)}it()`
	expect(summary(check({ 'a.test.ts': long(150), 'b.test.ts': long(151) }))).toEqual(['passed'])
	expect(summary(check({ 'a.test.ts': long(150), 'b.test.ts': long(150) }))).not.toEqual(['passed'])
})
