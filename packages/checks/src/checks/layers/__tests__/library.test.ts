import { expect, it } from 'vitest'

import { createLibrary } from '../../../testing/createLibrary.ts'
import { createProject, FRONTEND, LIBRARY, summary } from '../../../testing/createProject.ts'
import { layers } from '../layers.ts'

const check = (files: Record<string, string>, config: object = LIBRARY) => summary(layers(createLibrary(files, config)))

it('says that it could not check when nothing tells what is public', () => {
	const files = { 'package.json': '{ broken', 'src/index.ts': 'export const a = 1' }
	expect(summary(layers(createProject(LIBRARY, { ...files, '.fallowrc.json': '{ broken' })))).toEqual(['skipped'])
})

it('takes what package.json makes public for used, and asks for the rest', () => {
	const files = {
		'src/index.ts': 'export const half = 2',
		'src/price/third.ts': 'export const third = 3',
		'src/__tests__/index.test.ts': "import { half } from '../index.ts'\nhalf.toFixed()",
		'src/price/__tests__/third.test.ts': "import { third } from '../third.ts'\nthird.toFixed()",
	}
	expect(check(files)).toEqual(['layers/only-tests-use-it src/price/third.ts:1'])
})

it('takes a file for public that .fallowrc.json names, for a build that renames it', () => {
	const files = {
		'.fallowrc.json': '{ "entry": ["src/entries/tax.ts"] }',
		'src/entries/tax.ts': 'export const tax = 1',
		'src/entries/__tests__/tax.test.ts': "import { tax } from '../tax.ts'\ntax.toFixed()",
	}
	expect(check(files)).toEqual(['passed'])
})

it('lets its own code past a public index.ts, and not past a private one', () => {
	const files = {
		'src/price/index.ts': "export { price } from './price.ts'",
		'src/price/price.ts': 'export const price = 1',
		'src/tax/index.ts': "export { tax } from './tax.ts'",
		'src/tax/tax.ts': 'export const tax = 1',
		'src/index.ts':
			"import { price } from './price/price.ts'\nimport { tax } from './tax/tax.ts'\nexport const sum = price + tax",
	}
	expect(check(files)).toEqual(['layers/folder-internals src/index.ts:2'])
})

it.each(['process.env.MODE', 'import.meta.env.VITE_FOO'])('refuses %s everywhere, also in src/env.ts', code => {
	const files = { 'src/index.ts': "export { mode } from './env.ts'", 'src/env.ts': `export const mode = ${code}` }
	expect(check(files)).toEqual(['layers/environment src/env.ts:1'])
})

it("keeps Node's modules to a library for servers, except for their types", () => {
	const code =
		"import { join } from 'node:path'\nimport type { Stats } from 'node:fs'\nexport const a = (s: Stats) => join('a', String(s.size))"
	expect(check({ 'src/index.ts': code })).toEqual(['layers/server-only-module src/index.ts:1'])
	expect(check({ 'src/index.ts': code }, { kind: 'library', runsIn: 'browser' })).toEqual([
		'layers/server-only-module src/index.ts:1',
	])
	expect(check({ 'src/index.ts': code }, { kind: 'library', runsIn: 'server' })).toEqual(['passed'])
})

it('judges an option that only tests pass, unless others can pass it', () => {
	const code = 'export const NAME = (at: number, { step = 1 }: { step?: number } = {}) => at + step'
	const use = (name: string, from: string) => `import { ${name} } from '${from}'\n${name}(1, { step: 2 }).toFixed()`
	const files = {
		'src/index.ts': `import { inner } from './inner.ts'\n${code.replace('NAME', 'outer')}\nexport const both = inner(1)`,
		'src/inner.ts': code.replace('NAME', 'inner'),
		'src/__tests__/index.test.ts': use('outer', '../index.ts'),
		'src/__tests__/inner.test.ts': use('inner', '../inner.ts'),
	}
	expect(check(files)).toEqual(['layers/only-tests-pass-it src/inner.ts:1'])
})

it('applies the rules of domains to the ones it has, and none outside them', () => {
	const files = {
		'src/domains/price/index.ts': 'export const price = 1',
		'src/domains/price/models/prices.ts': 'export const prices = [1]',
		'src/domains/price/actions/getPrice.ts':
			"import { prices } from '../models/prices.ts'\nexport const getPrice = () => prices",
		'src/domains/price/utils/round.ts':
			"import { getPrice } from '../actions/getPrice.ts'\nexport const round = getPrice",
		'src/domains/tax/utils/tax.ts':
			"import { getPrice } from '../../price/actions/getPrice.ts'\nexport const tax = getPrice",
		'src/actions/a.ts': 'export const a = 1',
		'src/utils/b.ts': "import { a } from '../actions/a.ts'\nexport const b = a",
	}
	expect(check(files)).toEqual([
		'layers/index-is-types-only src/domains/price/index.ts:1',
		'layers/direction src/domains/price/utils/round.ts:1',
		'layers/cross-domain-code src/domains/tax/utils/tax.ts:1',
	])
})

it('lets the helpers of its tests use Node, because that is where tests run', () => {
	const files = {
		'src/index.ts': 'export const a = 1',
		'src/testing/fixture.ts': "import { join } from 'node:path'\nexport const fixture = () => join('a', 'b')",
		'src/__tests__/index.test.ts': "import { fixture } from '../testing/fixture.ts'\nfixture()",
	}
	expect(check(files)).toEqual(['passed'])
})

const USES_HELPER = "import { width } from './testing/width.ts'\nexport const wide = () => width"
const HELPER = { 'src/index.ts': 'export const a = 1', 'src/testing/width.ts': 'export const width = 1' }

it('lets stories share the helpers of tests, and the settings of tools use them', () => {
	const settings = USES_HELPER.replace('./testing', './src/testing')
	const files = {
		...HELPER,
		'src/a.stories.ts': USES_HELPER,
		'src/b.stories.tsx': USES_HELPER,
		'vitest.setup.ts': settings,
		'.storybook/preview.ts': settings.replace('./src', '../src'),
	}
	expect(check(files)).toEqual(['passed'])
})

it('keeps Node out of the helpers that stories run in a browser, also through another helper', () => {
	const files = {
		'src/index.ts': 'export const a = 1',
		'src/a.stories.ts': USES_HELPER,
		'src/testing/width.ts': "import { read } from './read.ts'\nexport const width = read()",
		'src/testing/read.ts':
			"import { readFileSync } from 'node:fs'\nexport const read = () => readFileSync('a').length",
		// Only a type of it gets into the browser, so nothing.
		'src/testing/save.ts':
			"import { rmSync } from 'node:fs'\nexport type Save = () => void\nexport const save = () => rmSync('a')",
		'src/b.stories.ts': "import type { Save } from './testing/save.ts'\nexport const b: Save = () => {}",
	}
	const found = ['layers/server-only-module src/testing/read.ts:1']
	expect(check(files)).toEqual(found)
	expect(check(files, { kind: 'library', runsIn: 'browser' })).toEqual(found)
	expect(check(files, { kind: 'library', runsIn: 'server' })).toEqual(['passed'])
	const { 'src/a.stories.ts': _story, ...rest } = files
	const preview = { '.storybook/preview.ts': USES_HELPER.replace('./testing', '../src/testing') }
	expect(check({ ...rest, ...preview })).toEqual(found)
	const main = { '.storybook/main.ts': USES_HELPER.replace('./testing', '../src/testing') }
	expect(check({ ...rest, ...main })).toEqual(['passed'])
})

it.each([
	['the code of a library', { 'src/index.ts': USES_HELPER }, LIBRARY, 'src/index.ts'],
	['a story of an app', { 'src/a.stories.ts': USES_HELPER }, FRONTEND, 'src/a.stories.ts'],
])('keeps the helpers of tests out of %s', (_name, files, kind, file) => {
	expect(check({ ...HELPER, ...files }, kind)).toContain(`layers/testing-in-production ${file}:1`)
})

it("doesn't take a file for public because a script of the library runs it", () => {
	const files = {
		'package.json': JSON.stringify({ exports: './src/index.ts', scripts: { gen: 'node src/tables/index.ts' } }),
		'src/index.ts': "import { gen } from './tables/gen.ts'\nexport const a = gen",
		'src/tables/index.ts': "export { gen } from './gen.ts'",
		'src/tables/gen.ts': 'export const gen = 1',
	}
	expect(check(files)).toEqual(['layers/folder-internals src/index.ts:1'])
})

it('takes a tested program for used when a script of the library runs it', () => {
	const files = {
		'src/index.ts': 'export const a = 1',
		'src/tables/write.ts': 'export const write = () => 1\nwrite()',
		'src/tables/__tests__/write.test.ts': "import { write } from '../write.ts'\nwrite()",
	}
	const manifest = (scripts: object) => ({ 'package.json': JSON.stringify({ exports: './src/index.ts', scripts }) })
	expect(check({ ...files, ...manifest({ gen: 'node src/tables/write.ts' }) })).toEqual(['passed'])
	expect(check({ ...files, ...manifest({}) })).toEqual(['layers/only-tests-use-it src/tables/write.ts:1'])
})
