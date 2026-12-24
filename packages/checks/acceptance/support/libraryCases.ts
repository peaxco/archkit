import { UNUSED } from './brokenCase.ts'
import type { BrokenCase } from './brokenCase.ts'

const PRICING = 'packages/pricing'
const SRC = `${PRICING}/src`

const unusedIn = (name: string, file: string, code: string, ...rules: readonly string[]): BrokenCase => ({
	name,
	files: { [`${SRC}/${file}`]: `${code}\n` },
	expected: [UNUSED, ...rules],
})

const PUBLIC = `export { addTax } from './domains/tax/actions/index.ts'
export { formatPrice } from './money/formatPrice.ts'
export { one } from './money/one.ts'
export type { TaxedPrice } from './domains/tax/index.ts'
`

const CIRCLE_TEST = `import { expect, it } from 'vitest'

import { one } from '../one.ts'

it('counts down', () => {
	expect(one(3)).toBe(1)
})
`

/** Used and tested, so that the circle is all there is to find. */
const circle = (comment = '') => ({
	[`${SRC}/index.ts`]: PUBLIC,
	[`${SRC}/money/one.ts`]: `${comment}import { two } from './two.ts'\n\nexport const one = (left: number): number => (left > 0 ? two(left) : 1)\n`,
	[`${SRC}/money/two.ts`]: `import { one } from './one.ts'\n\nexport const two = (left: number): number => one(left - 1)\n`,
	[`${SRC}/money/__tests__/one.test.ts`]: CIRCLE_TEST,
})

const manifest = (name: string, fields: object) =>
	`${JSON.stringify({ name: `@demo/${name}`, version: '0.0.0', private: true, type: 'module', ...fields }, null, '\t')}\n`

/** A package.json written here doesn't list the packages that the code and its tests use. */
const LISTS_NOTHING = ['biome/correctness/noUndeclaredDependencies', 'fallow/unlisted-dep']

export const BROKEN_LIBRARY: readonly BrokenCase[] = [
	unusedIn(
		'an environment variable in a library',
		'mode.ts',
		"export const mode = () => process.env['MODE']",
		'biome/style/noProcessEnv',
		'layers/environment',
	),
	unusedIn(
		"Node's modules in a library that runs anywhere",
		'money/join.ts',
		"import { join } from 'node:path'\n\nexport const joined = () => join('a', 'b')",
		'layers/server-only-module',
	),
	{
		name: 'a library that imports an app',
		files: {
			'apps/api/src/app/half.ts': 'export const half = 2\n',
			[`${SRC}/money/half.ts`]:
				"import { half } from '../../../../apps/api/src/app/half.ts'\n\nexport const one = half / 2\n",
		},
		expected: [UNUSED, 'layers/outside-project'],
	},
	unusedIn(
		'a domain of a library with its layers upside down',
		'domains/tax/utils/index.ts',
		"import { addTax } from '../actions/addTax.ts'\n\nexport const twice = (net: number) => addTax(addTax(net, 1).gross, 1)",
		'layers/direction',
	),
	unusedIn(
		'a folder that no domain of a library has',
		'domains/tax/routes/rate.ts',
		'export const rate = 1',
		'structure/unknown-domain-folder',
	),
	{ name: 'files that import each other in a circle', files: circle(), expected: ['fallow/circular-dependency'] },
	{
		name: 'a circle of files hidden by a comment',
		files: circle('// fallow-ignore-next-line circular-dependency -- they have always been like this\n'),
		expected: ['setup/fallow'],
	},
	{
		name: 'packages that need each other',
		files: {
			[`${PRICING}/package.json`]: manifest('pricing', {
				exports: './src/index.ts',
				dependencies: { '@demo/contracts': 'workspace:*' },
			}),
			'packages/contracts/package.json': manifest('contracts', {
				exports: { './*': './src/domains/*' },
				dependencies: { '@demo/pricing': 'workspace:*' },
			}),
		},
		expected: [...LISTS_NOTHING, 'fallow/unused-dep', 'packageCycles/cycle'],
	},
	{
		name: 'a library that does not say what is public',
		files: { [`${PRICING}/package.json`]: manifest('pricing', {}) },
		// Then only the test of src/index.ts uses what that file names.
		expected: [...LISTS_NOTHING, 'layers/only-tests-use-it', 'setup/package-exports'],
	},
	{
		name: 'a frontend that uses a library for servers',
		files: {
			[`${PRICING}/archkit.json`]: '{ "kind": "library", "runsIn": "server" }\n',
			'apps/web/src/utils/price.ts':
				"import { addTax } from '@demo/pricing'\n\nexport const price = addTax(1, 1)\n",
		},
		// The web app doesn't list the library either.
		expected: [...LISTS_NOTHING, UNUSED, 'layers/library-runs-elsewhere'],
	},
	{
		name: 'a test of a library outside src',
		files: {
			[`${PRICING}/tests/adding.test.ts`]:
				"import { expect, it } from 'vitest'\n\nit('adds', () => {\n	expect(1 + 1).toBe(2)\n})\n",
		},
		expected: ['fallow/boundary-coverage', UNUSED, 'structure/test-outside-tests-folder'],
	},
	{
		name: 'domains of a library that nothing keeps apart',
		files: { [`${PRICING}/.fallowrc.json`]: '{ "entry": [] }\n' },
		expected: ['setup/fallow'],
	},
]
