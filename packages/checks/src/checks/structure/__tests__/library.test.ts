import { expect, it } from 'vitest'

import { createLibrary } from '../../../testing/createLibrary.ts'
import { summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const check = (files: Record<string, string>) => summary(structure(createLibrary(files)))

const TEST = "import { expect, it } from 'vitest'\nit('adds', () => { expect(1 + 1).toBe(2) })"

it('leaves folders outside domains to the library', () => {
	const files = {
		'src/index.ts': 'export const a = 1',
		'src/schemas/user.ts': 'export const one = 1\nexport const two = 2',
		'src/actions/deep/er/run.ts': 'export const three = 3\nexport const four = 4',
		'src/actions/deep/er/__tests__/run.test.ts': TEST,
		'src/actions/deep/er/__tests__/run.e2e.ts': TEST,
	}
	expect(check(files)).toEqual(['passed'])
})

it('applies the rules of domains to the ones it has', () => {
	const files = {
		'src/domains/price/index.ts': 'export type Price = number',
		'src/domains/price/round.ts': 'export const round = 1',
		'src/domains/price/routes/index.ts': 'export const routes = 1',
		'src/domains/price/actions/getPrice.ts': 'export const getPrice = 1\nexport const other = 2',
		'src/domains/price/actions/deep/er/__tests__/getPrice.test.ts': TEST,
	}
	expect(check(files)).toEqual([
		'structure/file-in-domain-root src/domains/price/round.ts:1',
		'structure/unknown-domain-folder src/domains/price/routes/index.ts:1',
		'structure/tests-folder-place src/domains/price/actions/deep/er/__tests__/getPrice.test.ts:1',
		'structure/more-than-one-export src/domains/price/actions/getPrice.ts:2',
	])
})

it('finds tests outside src/, which nothing else would look at', () => {
	expect(check({ 'src/index.ts': 'export const a = 1', 'tests/a.test.ts': TEST, 'tests/helper.ts': '' })).toEqual([
		'structure/test-outside-tests-folder tests/a.test.ts:1',
	])
})

it('lets a public file gather what others may use, by name and only from the library itself', () => {
	const files = {
		'src/index.ts': "export { a } from './one/a.ts'\nexport { z } from 'zod'\nexport * from './two.ts'",
		'src/one/a.ts': 'export const a = 1',
		'src/two.ts': "export { a } from './one/a.ts'",
	}
	expect(check(files)).toEqual([
		'structure/export-all src/index.ts:3',
		'structure/export-from-elsewhere src/index.ts:2',
		'structure/export-from-elsewhere src/two.ts:1',
	])
})

it('asks for an index.ts in a folder of helpers only inside a domain', () => {
	const files = {
		'package.json': JSON.stringify({ exports: { './price': './src/utils/price.ts' } }),
		'src/utils/price.ts': 'export const price = 1',
		'src/lib/round/round.ts': 'export const round = 1',
		'src/domains/tax/utils/rate.ts': 'export const rate = 1',
	}
	expect(check(files)).toEqual(['structure/missing-folder-index src/domains/tax/utils:1'])
})
