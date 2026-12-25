import { chmodSync, symlinkSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { BACKEND, createProject, FRONTEND, LIBRARY, summary } from '../../../testing/createProject.ts'
import { coverage } from '../coverage.ts'
import { runUnitTests } from '../unitTests.ts'

const NODE_MODULES = path.resolve(import.meta.dirname, '../../../../../../node_modules')

/** Stands in for jsdom: vitest has Vite compile the code for a browser, which is another build of each file. */
const BROWSER = `export default {
	name: 'browser',
	viteEnvironment: 'client',
	setup: () => ({ teardown() {} }),
}
`

const VITEST = (environment: string) => `import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		projects: [{ test: { name: 'unit', environment: '${environment}', include: ['src/**/__tests__/*.test.ts'] } }],
	},
})
`

/**
 * Eleven ways through it, so its score is 132 when no test runs it and 11 when they run all of it. The limit is 30, and
 * fallow's guess is over it: 37 for code that a test imports.
 */
const PRICE = `type Size = 'xs' | 's' | 'm' | 'l' | 'xl' | 'xxl' | 'crate' | 'pallet' | 'one'

/** A type and a comment, which are gone once it is compiled. */
export function priceOf(size: Size, isMember: boolean): number {
	if (isMember && size === 'xs') {
		return 1
	}
	if (size === 'xs') {
		return 2
	}
	if (size === 's') {
		return 3
	}
	if (size === 'm') {
		return 4
	}
	if (size === 'l') {
		return 5
	}
	if (size === 'xl') {
		return 6
	}
	if (size === 'xxl') {
		return 7
	}
	if (size === 'crate') {
		return 8
	}
	if (size === 'pallet') {
		return 9
	}
	return 10
}
`

const pricesFor = (sizes: readonly string[]) => `import { expect, it } from 'vitest'

import { priceOf } from '../price.ts'

it.each(${JSON.stringify(sizes)} as const)('has a price for %s', size => {
	expect(priceOf(size, true)).toBeGreaterThan(0)
	expect(priceOf(size, false)).toBeGreaterThan(0)
})
`
const EVERY_SIZE = ['xs', 's', 'm', 'l', 'xl', 'xxl', 'crate', 'pallet', 'one']

/** Runs the unit tests as the tests check does, and then this check, both with the real tools. */
function measured(files: Readonly<Record<string, string>>, kind: object = LIBRARY) {
	const project = createProject(kind, {
		'package.json': '{ "name": "demo", "type": "module", "exports": { ".": "./src/price.ts" } }',
		'browser.ts': BROWSER,
		'vitest.config.ts': VITEST(kind === FRONTEND ? './browser.ts' : 'node'),
		...files,
	})
	symlinkSync(NODE_MODULES, path.join(project.root, 'node_modules'))
	expect(runUnitTests(project.root, ['run', '--project', 'unit'])).toMatchObject({ exitCode: 0 })
	return coverage(project)
}

it('skips a project without tests', () => {
	expect(coverage(createProject(BACKEND, { 'src/a.ts': 'export const a = 1\n' }))).toMatchObject({
		status: 'skipped',
		reason: 'Nothing to check yet',
	})
})

it('skips when the tests check did not run the unit tests', () => {
	const project = createProject(BACKEND, { 'src/__tests__/a.test.ts': 'export const a = 1\n' })
	expect(coverage(project)).toMatchObject({ status: 'skipped', reason: expect.stringMatching(/did not run/) })
})

it('skips the top of a monorepo, which has no code of its own', () => {
	expect(coverage(createProject({ kind: 'monorepo' }, {}))).toMatchObject({ status: 'skipped' })
})

it.each([
	['library', LIBRARY],
	['backend', BACKEND],
	['frontend', FRONTEND],
])('passes a complex function whose branches the tests run: %s', (_, kind) => {
	const files = { 'src/price.ts': PRICE, 'src/__tests__/price.test.ts': pricesFor(EVERY_SIZE) }
	expect(measured(files, kind)).toEqual({ status: 'passed', check: 'coverage' })
})

it('fails the same function when the tests barely run it, and says how much they ran', () => {
	const files = { 'src/price.ts': PRICE, 'src/__tests__/price.test.ts': pricesFor(['xs']) }
	expect(measured(files)).toMatchObject({
		status: 'failed',
		findings: [
			{
				rule: 'coverage/crap',
				file: 'src/price.ts',
				line: 4,
				message: expect.stringMatching(/^priceOf .* run \d+% of it \(CRAP [\d.]+, measured\)\.$/),
			},
		],
	})
})

it('adds up what several test files run', () => {
	const files = {
		'src/price.ts': PRICE,
		'src/__tests__/small.test.ts': pricesFor(EVERY_SIZE.slice(0, 3)),
		'src/__tests__/large.test.ts': pricesFor(EVERY_SIZE.slice(3)),
	}
	expect(measured(files)).toMatchObject({ status: 'passed' })
})

it('counts code that no unit test loads as not run, also when a test imports what imports it', () => {
	const files = {
		'src/price.ts': PRICE,
		'src/total.ts':
			"import { priceOf } from './price.ts'\n\nexport const total = () => priceOf('xs', true) + priceOf('s', true)\n",
		'src/__tests__/total.test.ts': `import { expect, it, vi } from 'vitest'

import { total } from '../total.ts'

vi.mock('../price.ts', () => ({ priceOf: () => 2 }))

it('adds the prices', () => {
	expect(total()).toBe(4)
})
`,
	}
	expect(measured(files)).toMatchObject({
		findings: [{ file: 'src/price.ts', message: expect.stringContaining('run 0% of it (CRAP 132, measured)') }],
	})
})

it('gives no score to what only the browser tests of a library run, and still scores the rest', () => {
	const files = {
		'src/price.ts': PRICE,
		'src/one.ts': 'export const one = 1\n',
		'src/__tests__/one.test.ts':
			"import { expect, it } from 'vitest'\n\nimport { one } from '../one.ts'\n\nit('is one', () => {\n\texpect(one).toBe(1)\n})\n",
		'src/__tests__/price.e2e.ts':
			"import { test } from '@playwright/test'\n\nimport { priceOf } from '../price.ts'\n\ntest('has a price', () => {\n\tpriceOf('xs', true)\n})\n",
	}
	expect(measured(files)).toMatchObject({ status: 'passed' })
	expect(measured({ ...files, 'src/fee.ts': PRICE })).toMatchObject({
		findings: [{ rule: 'coverage/crap', file: 'src/fee.ts' }],
	})
})

const ONE = {
	'src/one.ts': 'export const one = 1\n',
	'src/__tests__/one.test.ts':
		"import { expect, it } from 'vitest'\n\nimport { one } from '../one.ts'\n\nit('is one', () => {\n\texpect(one).toBe(1)\n})\n",
}

/** Calls what it shows, and has a function as complex of its own. */
const PRICE_STORY = `import { priceOf } from './price.ts'\n\nexport const Basic = { play: () => priceOf('xs', true) }\n${PRICE.replace('priceOf', 'playPrice')}`

it('gives no score to stories, what only they import and the settings of tools', () => {
	const files = {
		...ONE,
		'src/price.ts': PRICE,
		'src/price.stories.tsx': PRICE_STORY,
		'.storybook/main.ts': PRICE,
		'vitest.stories.config.ts': PRICE,
	}
	expect(measured(files)).toMatchObject({ status: 'passed' })
	// Neither a story nor a test leads to these, and a name alone makes no setting of code in src.
	const result = measured({ ...files, 'src/fee.ts': PRICE, 'src/fee.config.ts': PRICE })
	expect(summary(result)).toEqual(['coverage/crap src/fee.config.ts:4', 'coverage/crap src/fee.ts:4'])
})

it('still scores the stories of an app, and what they import', () => {
	const files = {
		...ONE,
		'src/price.ts': PRICE,
		'src/price.stories.tsx': PRICE_STORY,
	}
	expect(summary(measured(files, FRONTEND))).toEqual([
		'coverage/crap src/price.stories.tsx:7',
		'coverage/crap src/price.ts:4',
	])
})

it.each([
	['no report', 'exit 0'],
	// Else every function would count as not run.
	[
		'a report without files',
		'for arg; do case $arg in *reportsDirectory=*) echo "[]" > "$(echo "$arg" | cut -d= -f2)/loaded.json";; esac; done',
	],
])('says so when nothing was measured, and gives no score: %s', (_, script) => {
	const project = createProject(BACKEND, {
		'src/price.ts': PRICE,
		'src/__tests__/price.test.ts': pricesFor(['xs']),
		'node_modules/.bin/vitest': `#!/bin/sh\n${script}\n`,
	})
	chmodSync(path.join(project.root, 'node_modules/.bin/vitest'), 0o755)
	runUnitTests(project.root, ['run'])
	expect(coverage(project)).toMatchObject({
		findings: [{ rule: 'coverage/failed', message: expect.stringMatching(/^Nothing was measured/) }],
	})
})
