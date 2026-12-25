import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, expect, it } from 'vitest'

import { AUTHOR, addLibrary, exampleProject, failures, generate, removeGenerated, run } from './support/generate.ts'

afterEach(removeGenerated)

/** Only the library has moved to archkit: the root's own gates and the other packages are as the team made them. */
function movingMonorepo() {
	const root = generate('--monorepo --backend')
	const library = addLibrary(root, 'pricing')
	const others = ['apps/api', 'packages/contracts']
	for (const folder of others) {
		rmSync(path.join(root, folder, 'archkit.json'))
	}
	const unchecked = others.map(folder => ({ path: folder, reason: 'It moves to archkit later' }))
	writeFileSync(path.join(root, 'archkit.json'), `${JSON.stringify({ kind: 'monorepo', unchecked })}\n`)
	writeFileSync(path.join(root, 'commitlint.config.mjs'), 'export default {}\n')
	run(root, 'git', ['add', '-A'])
	run(root, 'git', [...AUTHOR, 'commit', '--no-verify', '-qm', 'chore(pricing): move to archkit'])
	run(root, 'git', ['branch', '-f', 'main', 'HEAD'])
	return { root, library }
}

it('keeps one library of a monorepo current, and wants its changed code to be run by a test', () => {
	const { root, library } = movingMonorepo()
	expect(failures(library, 'full')).toEqual([])

	const tsconfig = path.join(library, 'tsconfig.json')
	writeFileSync(
		tsconfig,
		readFileSync(tsconfig, 'utf8').replace('"noImplicitReturns": true', '"noImplicitReturns": false'),
	)
	expect(failures(library, 'fast')).toEqual(['setup/typescript tsconfig.json'])
	run(library, 'yarn', ['run', '-T', 'archkit', 'sync'])
	expect(failures(library, 'fast')).toEqual([])
	run(root, 'git', ['diff', '--exit-code'])

	const manifest = path.join(library, 'package.json')
	writeFileSync(
		manifest,
		readFileSync(manifest, 'utf8').replace('"private"', '"description": "Prices",\n\t"private"'),
	)
	expect(failures(library, 'full')).toEqual([])

	writeFileSync(path.join(library, 'src/clamp.ts'), CLAMP_WITH_LIMITS)
	expect(failures(library, 'full')).toEqual(['mutation/never-run .'])
	// Also beside a change that the tests do run.
	writeFileSync(path.join(library, 'src/clamp.ts'), CLAMP_WITH_LIMITS.replace(SHORT_CLAMP, LONG_CLAMP))
	expect(failures(library, 'full')).toEqual(['mutation/never-run .'])
	const test = path.join(library, 'src/__tests__/clamp.test.ts')
	writeFileSync(test, `${readFileSync(test, 'utf8')}${LIMITS_TEST}`)
	expect(failures(library, 'full')).toEqual([])
})

it('scores a complex function by what the unit tests really ran of it', () => {
	const { library } = movingMonorepo()
	writeFileSync(path.join(library, 'src/priceOf.ts'), PRICE_OF)
	const index = path.join(library, 'src/index.ts')
	writeFileSync(index, `${readFileSync(index, 'utf8')}export { priceOf } from './priceOf.ts'\n`)
	const test = path.join(library, 'src/__tests__/priceOf.test.ts')
	writeFileSync(test, priceOfTest(PRICES))
	expect(failures(library, 'full')).toEqual([])
	writeFileSync(test, priceOfTest(PRICES.slice(0, 1)))
	expect(failures(library, 'full')).toContain('coverage/crap src/priceOf.ts')
})

it('measures a change that only property tests run', () => {
	const library = path.join(exampleProject('library'), 'packages/pricing/src')
	for (const test of [
		'__tests__/index.test.ts',
		'money/__tests__/formatPrice.test.ts',
		'domains/tax/actions/__tests__/addTax.test.ts',
	]) {
		rmSync(path.join(library, test))
	}
	// formatPrice() has no test left. fallow only gets to say so when it finds the property test again.
	expect(failures(path.dirname(library), 'full')).toContain('mutation/never-run .')
})

it('takes the stories of a library for browser tests, and asks for no unit test of the settings of tools', () => {
	const library = generate('--library --runs-in browser')
	const write = (file: string, text: string) => {
		mkdirSync(path.dirname(path.join(library, file)), { recursive: true })
		writeFileSync(path.join(library, file), text)
	}
	run(library, 'yarn', ['add', '-D', 'storybook', '@storybook/html-vite', '@storybook/addon-vitest'])
	run(library, 'npm', ['pkg', 'set', 'scripts.test:stories=vitest run --config vitest.stories.config.ts'])
	for (const [file, text] of Object.entries(STORYBOOK)) {
		write(file, text)
	}
	const config = path.join(library, 'vitest.config.ts')
	const unit = "name: 'unit',"
	writeFileSync(
		config,
		readFileSync(config, 'utf8').replace(unit, `${unit}\n\t\t\t\t\tsetupFiles: ['./vitest.setup.ts'],`),
	)
	expect(failures(library, 'full')).toEqual([])

	const index = path.join(library, 'src/index.ts')
	const publish = (file: string) =>
		writeFileSync(index, `${readFileSync(index, 'utf8')}export { priceOf as ${file} } from './${file}.ts'\n`)
	// Only a story runs it. fallow alone says that no unit test does. A copy of code in a story still counts as one.
	write('src/shown.ts', PRICE_OF)
	write('src/shown.stories.ts', SHOWN_STORY)
	publish('shown')
	expect(rulesFor(library, 'src/shown.ts')).toEqual([...COPIED, ...UNTESTED].sort())
	rmSync(path.join(library, 'src/shown.stories.ts'))
	expect(rulesFor(library, 'src/shown.ts')).toEqual(
		[...COPIED, ...UNTESTED, 'coverage/crap', 'mutation/never-run'].sort(),
	)
})

const COPIED = ['fallow/code-duplication', 'structure/repeated-code']
const UNTESTED = ['fallow/untested-export', 'fallow/untested-file']

/** The rules that a file breaks. mutation/never-run names no file, and only this one can be the cause. */
const rulesFor = (library: string, file: string) =>
	[
		...new Set(
			failures(library, 'full')
				.filter(line => line.endsWith(` ${file}`) || line === 'mutation/never-run .')
				.map(line => line.split(' ')[0]),
		),
	].sort()

/** So complex that fallow's guess fails it even when it is tested well. */
const PRICE_OF = `/** What a parcel of a size costs, in euros. */
export function priceOf(size: string): number {
	if (size === 'xs') {
		return 1
	}
	if (size === 's') {
		return 2
	}
	if (size === 'm') {
		return 3
	}
	if (size === 'l') {
		return 4
	}
	if (size === 'xl') {
		return 5
	}
	if (size === 'xxl') {
		return 6
	}
	if (size === 'pallet') {
		return 70
	}
	if (size === 'container') {
		return 800
	}
	if (size === 'letter') {
		return 11
	}
	if (size === 'bag') {
		return 12
	}
	return 9
}
`

/** Each has a function that no unit test runs. The story's is too complex for that as well. */
const STORYBOOK = {
	'.storybook/main.ts': `import type { StorybookConfig } from '@storybook/html-vite'

const config: StorybookConfig = {
	framework: '@storybook/html-vite',
	stories: ['../src/**/*.stories.ts'],
	addons: ['@storybook/addon-vitest'],
	viteFinal: vite => ({ ...vite, base: vite.base === '/' ? './' : vite.base }),
}

export default config
`,
	// Helpers that only stories and settings use, as fallow sees it.
	'src/testing/describeValue.ts': `export const describeValue = (value: number) => (value > 9 ? 'high' : 'low')
`,
	'src/testing/themeOf.ts': `export const themeOf = (hour: number) => (hour > 18 ? 'dark' : 'light')
`,
	'.storybook/preview.ts': `import { themeOf } from '../src/testing/themeOf.ts'

export default { initialGlobals: { theme: themeOf(12) } }
`,
	'vitest.stories.config.ts': `import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { defineConfig } from 'vitest/config'

const nameOf = (theme: string) => (theme === 'dark' ? 'stories' : 'stories-light')

export default defineConfig({
	plugins: [storybookTest({ configDir: '.storybook' })],
	test: { name: nameOf('dark') },
})
`,
	'vitest.setup.ts': `import { afterEach } from 'vitest'

globalThis.onerror ??= message => (message === '' ? null : message)
afterEach(() => {})
`,
	'src/clamp.stories.ts': `import { clamp } from './clamp.ts'
import { describeValue } from './testing/describeValue.ts'

export default { title: 'Clamp' }

export const Basic = {
	render: () => describeValue(clamp(11, 0, 10)),
	play: () => priceOf('xs'),
}

${PRICE_OF.replace('export ', '')}`,
}

const SHOWN_STORY = `import { priceOf } from './shown.ts'

export default { title: 'Shown' }

export const Basic = { render: () => String(priceOf('xs')) }
`

const PRICES = [
	['xs', 1],
	['s', 2],
	['m', 3],
	['l', 4],
	['xl', 5],
	['xxl', 6],
	['pallet', 70],
	['container', 800],
	['letter', 11],
	['bag', 12],
	['other', 9],
] as const

const priceOfTest = (prices: readonly (readonly [string, number])[]) => `import { expect, it } from 'vitest'

import { priceOf } from '../priceOf.ts'

it.each([
${prices.map(([size, price]) => `\t['${size}', ${price}],`).join('\n')}
])('prices %s at %d', (size, price) => {
	expect(priceOf(size)).toBe(price)
})
`

/** The tests load this file, so fallow finds no gap. But none of them gives a wrong range. */
const CLAMP_WITH_LIMITS = `/** A value kept in a range, also when the range is given the wrong way round. */
export function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max)
}

clamp.between = (value: number, one: number, other: number): number =>
	one > other ? clamp(value, other, one) : clamp(value, one, other)
`

const SHORT_CLAMP = 'return Math.min(Math.max(value, min), max)'
const LONG_CLAMP = `if (value < min) {
		return min
	}
	return value > max ? max : value`

const LIMITS_TEST = `
it.each([
	[0, 10],
	[10, 0],
])('keeps a value between %i and %i, in either order', (one, other) => {
	expect(clamp.between(-1, one, other)).toBe(0)
	expect(clamp.between(11, one, other)).toBe(10)
})
`
