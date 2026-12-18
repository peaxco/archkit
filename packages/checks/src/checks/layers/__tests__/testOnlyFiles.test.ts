import { expect, it } from 'vitest'

import { BACKEND, summary } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const check = (files: Record<string, string>, config: object = BACKEND) =>
	summary(layers(createTypedProject(config, files)))

const TEST = "import { half } from '../half.ts'\nhalf.toFixed()"
const HALF = { 'src/utils/half.ts': 'export const half = 2', 'src/utils/__tests__/half.test.ts': TEST }
const found = (file: string) => `layers/only-tests-use-it ${file}:1`

it('reports code that only tests lead to, also through a test helper or each other', () => {
	const files = {
		...HALF,
		'src/utils/third.ts': "import { fourth } from './fourth.ts'\nexport const third = () => fourth",
		'src/utils/fourth.ts': "import { third } from './third.ts'\nexport const fourth = () => third",
		'src/testing/helper.ts': "import { third } from '../utils/third.ts'\nexport const helper = third",
	}
	expect(check(files)).toEqual([
		found('src/utils/fourth.ts'),
		found('src/utils/half.ts'),
		found('src/utils/third.ts'),
	])
})

it.each([
	['other code', { 'src/app/a.ts': "import { half } from '../utils/half.ts'\nexport const a = half" }],
	[
		'an import of a type',
		{ 'src/app/a.ts': "import type { half } from '../utils/half.ts'\nexport type A = typeof half" },
	],
	['a config beside src', { 'vite.config.ts': "import { half } from './src/utils/half.ts'\nexport default half" }],
	['something outside that starts it', { '.fallowrc.json': '{ "entry": ["src/utils/half.ts"] }' }],
	['generated code', { 'src/routes.gen.ts': "import { half } from './utils/half.ts'\nexport const routes = half" }],
	['a worker', { 'src/main.ts': "new Worker(new URL('./utils/half.ts', import.meta.url))" }],
	['a glob', { 'src/main.ts': "export const all = import.meta.glob('./utils/*.ts')" }],
	[
		'a glob from the root',
		{ 'src/app/a.ts': "export const all = import.meta.glob(['/src/utils/*.ts', '!**/b.ts'])" },
	],
])('accepts tested code that is used by %s', (_name, files) => {
	expect(check({ ...HALF, ...files })).toEqual(['passed'])
})

it.each([
	["import.meta.glob(['./utils/*.ts', '!./utils/half.ts'])"],
	["new URL('./utils/half.ts', 'https://example.com')"],
	["import.meta.glob('./app/*.ts')"],
])('still reports it beside %s, which does not load it', code => {
	expect(check({ ...HALF, 'src/main.ts': `export const all = ${code}` })).toEqual([found('src/utils/half.ts')])
})

it('asks nobody to delete generated code', () => {
	const files = {
		'src/generated/a.ts': 'export const a = 1',
		'src/app/__tests__/a.test.ts': "import { a } from '../../generated/a.ts'\na.toFixed()",
	}
	expect(check(files)).toEqual(['passed'])
})

it('leaves contracts to the apps that use them', () => {
	expect(check(HALF, { kind: 'contracts' })).toEqual(['passed'])
})
