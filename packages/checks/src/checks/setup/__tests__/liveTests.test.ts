import { expect, it } from 'vitest'

import { BACKEND, createProject } from '../../../testing/createProject.ts'
import { checkLiveTests } from '../liveTests.ts'

const LIVE = { 'src/lib/pay/__tests__/pay.live.test.ts': '' }
const configOf = (...projects: readonly string[]) => ({
	'vitest.config.ts': `export default defineConfig({ test: { projects: [${projects.join(', ')}] } })`,
})
const LEAVES_OUT = configOf("{ test: { name: 'unit', exclude: ['a', '**/*.live.test.ts'] } }")
const RUNS = { 'vitest.live.config.ts': '' }

const check = (files: Readonly<Record<string, string>>) =>
	checkLiveTests(createProject(BACKEND, files)).map(({ rule, file }) => `${rule} ${file}`)

it('asks for nothing without a live test', () => {
	expect(check({ 'src/lib/pay/__tests__/pay.test.ts': '' })).toEqual([])
})

it.each([
	['a config of their own', LEAVES_OUT],
	[
		'more that is left out, and a name with a colour',
		configOf("{ test: { name: { label: 'unit' }, exclude: [...defaults, '**/*.live.test.{ts,tsx}'] } }"),
	],
])('accepts live tests with %s', (_name, config) => {
	expect(check({ ...LIVE, ...config, ...RUNS })).toEqual([])
})

it.each([
	['no config', {}],
	[
		'a config that includes them',
		configOf("{ test: { name: 'unit', include: ['**/*.live.test.ts'], exclude: ['a'] } }"),
	],
	['an exclude in a comment', configOf("{ test: { name: 'unit' /* , exclude: ['**/*.live.test.ts'] */ } }")],
	[
		'an exclude of another project',
		configOf("{ test: { name: 'visual', exclude: ['**/*.live.test.ts'] } }", "{ test: { name: 'unit' } }"),
	],
])('reports that the unit tests run them, with %s', (_name, config) => {
	expect(check({ ...LIVE, ...RUNS, ...config })).toEqual(['setup/live-tests vitest.config.ts'])
})

it('wants a live test with JSX left out as well, which a glob for .ts does not do', () => {
	const jsx = { 'src/__tests__/widget.live.test.tsx': '', ...RUNS }
	expect(check({ ...LIVE, ...jsx, ...LEAVES_OUT })).toEqual(['setup/live-tests vitest.config.ts'])
	const both = configOf("{ test: { name: 'unit', exclude: ['**/*.live.test.{ts,tsx}'] } }")
	expect(check({ ...LIVE, ...jsx, ...both })).toEqual([])
	expect(check({ ...jsx, ...configOf("{ test: { name: 'unit', exclude: ['**/*.live.test.*'] } }") })).toEqual([])
})

it('reports that nothing runs them', () => {
	expect(check({ ...LIVE, ...LEAVES_OUT })).toEqual(['setup/live-tests vitest.live.config.ts'])
})
