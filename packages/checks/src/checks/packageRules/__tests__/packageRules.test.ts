import path from 'node:path'

import { expect, it } from 'vitest'

import { loadProject } from '../../../lib/project.ts'
import { createMonorepo } from '../../../testing/createMonorepo.ts'
import { BACKEND, createProject, FRONTEND, LIBRARY, summary } from '../../../testing/createProject.ts'
import { packageRules } from '../packageRules.ts'

const SERVER = 'node_modules/@acme/server'
const APP = { ...BACKEND, rulesFrom: ['@acme/server'] }
const MANIFEST = JSON.stringify({ name: 'app', dependencies: { '@acme/server': '1.0.0' } })
const REASON = 'It sends what is left before a Worker stops.'

const ANALYTICS = {
	id: 'analytics',
	modules: [{ name: 'tracker-node' }],
	use: { entry: '@acme/server/analytics', names: ['captureError', 'captureEvent'] },
	reason: REASON,
}
const CORS = {
	id: 'cors',
	modules: [{ name: 'hono/cors', only: ['cors'] }],
	use: { entry: '@acme/server', names: ['allowOrigins'] },
	reason: 'It knows the addresses of every app.',
}

const rulesOf = (...useInstead: readonly object[]) => JSON.stringify({ version: 1, useInstead })

/** As a registry delivers it: built, with types. */
const INSTALLED = {
	'package.json': MANIFEST,
	[`${SERVER}/package.json`]: JSON.stringify({
		name: '@acme/server',
		exports: {
			'.': { types: './dist/index.d.ts', import: './dist/index.js' },
			'./analytics': { types: './dist/analytics.d.ts', import: './dist/analytics.js' },
		},
	}),
	[`${SERVER}/archkit.rules.json`]: rulesOf(ANALYTICS, CORS),
	[`${SERVER}/dist/index.d.ts`]: 'export declare const allowOrigins: () => void',
	[`${SERVER}/dist/analytics.d.ts`]: "export * from './capture'\nexport { captureEvent } from './events.js'",
	[`${SERVER}/dist/capture.d.ts`]: "export * from './analytics.js'\nexport declare function captureError(): void",
}

const run = (files: Readonly<Record<string, string>>, config: object = APP) =>
	packageRules(createProject(config, { ...INSTALLED, ...files }))
const check = (code: string, file = 'src/app/report.ts') => summary(run({ [file]: code }))
const problems = (files: Readonly<Record<string, string>>, config?: object) => summary(run(files, config))

const REFUSED = ['packageRules/@acme/server/analytics src/app/report.ts:2']

it('names the replacement, and says why it is better', () => {
	expect(run({ 'src/app/report.ts': "import { Tracker } from 'tracker-node'" })).toEqual({
		status: 'failed',
		check: 'packageRules',
		findings: [
			{
				rule: 'packageRules/@acme/server/analytics',
				file: 'src/app/report.ts',
				line: 1,
				message: `@acme/server replaces tracker-node. ${REASON}`,
				fix: 'Import captureError or captureEvent from @acme/server/analytics.',
			},
		],
	})
})

it.each([
	["import { Tracker } from 'tracker-node'"],
	["import Tracker from 'tracker-node'"],
	["import * as tracker from 'tracker-node'"],
	["import { Tracker, type Options } from 'tracker-node'"],
	["import 'tracker-node'"],
	["import { Tracker } from 'tracker-node/edge'"],
	["export { Tracker } from 'tracker-node'"],
	["export * from 'tracker-node'"],
	["const tracker = await import('tracker-node')"],
	["const tracker = require('tracker-node')"],
	['const tracker = require(`tracker-node`)'],
	["import tracker = require('tracker-node')"],
])('refuses %s', code => {
	expect(check(`\n${code}`)).toEqual(REFUSED)
})

it.each([
	["import type { Tracker } from 'tracker-node'"],
	["import { type Tracker } from 'tracker-node'"],
	["export type { Tracker } from 'tracker-node'"],
	["import type tracker = require('tracker-node')"],
	["import { Tracker } from 'tracker-node-extra'"],
	["import { captureError } from '@acme/server/analytics'"],
	["const name = 'tracker-node'"],
	['const tracker = require(name)'],
])('allows %s', code => {
	expect(check(code)).toEqual(['passed'])
})

it.each([
	["import { cors } from 'hono/cors'", 'cors of hono/cors'],
	["import { cors as own, other } from 'hono/cors'", 'cors of hono/cors'],
	["import * as all from 'hono/cors'", 'cors of hono/cors'],
	["export * from 'hono/cors'", 'cors of hono/cors'],
	["await import('hono/cors')", 'cors of hono/cors'],
	["const { cors } = await import('hono/cors')", 'cors of hono/cors'],
	["const { cors: own } = require('hono/cors')", 'cors of hono/cors'],
	["const { other, ...rest } = await import('hono/cors')", 'cors of hono/cors'],
	["const { [name]: own } = await import('hono/cors')", 'cors of hono/cors'],
	["const all = await import('hono/cors')", 'cors of hono/cors'],
	["const own = (await import('hono/cors')).cors", 'cors of hono/cors'],
	["const own = require('hono/cors')['cors']", 'cors of hono/cors'],
	["const own = import('hono/cors').then(({ cors }) => cors)", 'cors of hono/cors'],
	["const own = import('hono/cors').then(all => all.other)", 'cors of hono/cors'],
	["const own = import('hono/cors').then(use)", 'cors of hono/cors'],
])('refuses only some names of a module: %s', (code, taken) => {
	expect(run({ 'src/app/createApp.ts': code })).toMatchObject({
		findings: [{ rule: 'packageRules/@acme/server/cors', message: expect.stringContaining(`replaces ${taken}.`) }],
	})
})

it.each([
	["import { other } from 'hono/cors'"],
	["import { type cors, other } from 'hono/cors'"],
	["import { cors } from 'hono'"],
	["const { other } = await import('hono/cors')"],
	["const { 'other': own } = require('hono/cors')"],
	["const own = (await import('hono/cors')).other"],
	["const own = require('hono/cors').other"],
	["const own = import('hono/cors').then(({ other }) => other)"],
	["import { cors } from './cors.ts'"],
])('allows the other names: %s', code => {
	expect(check(code)).toEqual(['passed'])
})

it('refuses the default export when a rule names it', () => {
	const rule = { ...ANALYTICS, modules: [{ name: 'tracker-node', only: ['default'] }] }
	const files = {
		[`${SERVER}/archkit.rules.json`]: rulesOf(rule),
		'src/a.ts': "import tracker from 'tracker-node'",
		'src/b.ts': "import { Tracker } from 'tracker-node'",
		// It passes on every name but the default one.
		'src/c.ts': "export * from 'tracker-node'",
		'src/d.ts': "export * as tracker from 'tracker-node'",
	}
	expect(problems(files)).toEqual([
		'packageRules/@acme/server/analytics src/a.ts:1',
		'packageRules/@acme/server/analytics src/d.ts:1',
	])
})

it('takes fs and node:fs for the same module', () => {
	const files = {
		[`${SERVER}/archkit.rules.json`]: rulesOf({ ...ANALYTICS, modules: [{ name: 'fs' }] }),
		'src/a.ts': "import { readFile } from 'node:fs/promises'",
	}
	expect(problems(files)).toEqual(['packageRules/@acme/server/analytics src/a.ts:1'])
})

it.each(['src/app/__tests__/report.test.ts', 'src/testing/tracker.ts', 'src/generated/tracker.ts', 'scripts/send.ts'])(
	'leaves out %s',
	file => {
		expect(check("import { Tracker } from 'tracker-node'", file)).toEqual(['passed'])
	},
)

it('reports an import once for each package with a rule about it', () => {
	const files = {
		'package.json': JSON.stringify({ devDependencies: { '@acme/server': '1.0.0', watch: '1.0.0' } }),
		'node_modules/watch/package.json': JSON.stringify({ name: 'watch', exports: './index.js' }),
		'node_modules/watch/index.js': 'export const watch = 1',
		'node_modules/watch/archkit.rules.json': rulesOf({ ...ANALYTICS, use: { entry: 'watch', names: ['watch'] } }),
		'src/a.ts': "import { Tracker } from 'tracker-node'",
	}
	expect(problems(files, { ...APP, rulesFrom: ['@acme/server', 'watch', 'watch'] })).toEqual([
		'packageRules/@acme/server/analytics src/a.ts:1',
		'packageRules/watch/analytics src/a.ts:1',
	])
})

it('says that two rules cannot both be followed', () => {
	const files = {
		'package.json': JSON.stringify({ dependencies: { '@acme/server': '1.0.0', watch: '1.0.0' } }),
		'node_modules/watch/package.json': JSON.stringify({ name: 'watch', exports: './index.js' }),
		'node_modules/watch/index.js': 'export const watch = 1',
		'node_modules/watch/archkit.rules.json': rulesOf({
			...ANALYTICS,
			modules: [{ name: '@acme/server/analytics' }],
			use: { entry: 'watch', names: ['watch'] },
		}),
	}
	expect(run(files, { ...APP, rulesFrom: ['@acme/server', 'watch'] })).toMatchObject({
		findings: [
			{
				rule: 'packageRules/conflict',
				message:
					'The rule watch/analytics refuses @acme/server/analytics, and @acme/server/analytics sends to it.',
			},
		],
	})
})

const without = (file: string) => Object.fromEntries(Object.entries(INSTALLED).filter(([name]) => name !== file))

it.each([
	['not-a-dependency', { ...INSTALLED, 'package.json': '{ "name": "app" }' }],
	['not-a-dependency', { ...INSTALLED, 'package.json': '{ "name": "@acme/server" }' }],
	['not-a-dependency', without('package.json')],
	['not-installed', { 'package.json': MANIFEST }],
	['no-rules-file', without(`${SERVER}/archkit.rules.json`)],
	['newer-rules', { ...INSTALLED, [`${SERVER}/archkit.rules.json`]: '{ "version": 2, "mustCall": [] }' }],
])('never passes without the rules: %s', (problem, files) => {
	const code = { 'src/a.ts': "import { Tracker } from 'tracker-node'" }
	const project = createProject(APP, { ...files, ...code, 'archkit.json': JSON.stringify(APP, null, '\t') })
	expect(summary(packageRules(project))).toEqual([`packageRules/${problem} archkit.json:6`])
})

it.each([
	['{', 'not JSON'],
	['{ "useInstead": [] }', 'version'],
	['{ "version": 1 }', 'useInstead'],
	[rulesOf(), 'useInstead'],
	[JSON.stringify({ version: 1, useInstead: [ANALYTICS], mustCall: [] }), 'mustCall'],
	[rulesOf({ ...ANALYTICS, addresses: [] }), 'addresses'],
	[rulesOf({ ...ANALYTICS, id: 'No spaces' }), 'kebab-case'],
	[rulesOf({ ...ANALYTICS, modules: [{ name: '../tracker.ts' }] }), 'Name a module'],
	[rulesOf({ ...ANALYTICS, reason: 'because' }), 'Say why'],
	[rulesOf({ ...ANALYTICS, reason: 'One line,\nand another one' }), 'one line'],
	[rulesOf(ANALYTICS, ANALYTICS), 'same id'],
	[rulesOf({ ...ANALYTICS, use: { entry: 'other', names: ['a'] } }), 'which is not in @acme/server'],
	[rulesOf({ ...ANALYTICS, use: { entry: '@acme/server-extra', names: ['a'] } }), 'which is not in @acme/server'],
])('refuses a rules file such as %s', (text, message) => {
	expect(run({ [`${SERVER}/archkit.rules.json`]: text })).toMatchObject({
		findings: [{ rule: 'packageRules/invalid-rules', message: expect.stringContaining(message) }],
	})
})

it.each([
	['@acme/server/analytics', ['captureError', 'gone'], "sends to gone, which @acme/server/analytics doesn't export"],
	['@acme/server/gone', ['captureError'], 'sends to @acme/server/gone, and no file is found'],
])('refuses a rule that sends to nothing: %s %s', (entry, names, message) => {
	const files = { [`${SERVER}/archkit.rules.json`]: rulesOf({ ...ANALYTICS, use: { entry, names } }) }
	expect(run(files)).toMatchObject({
		findings: [{ rule: 'packageRules/missing-export', message: expect.stringContaining(message) }],
	})
})

const WORKSPACES = {
	'apps/api/archkit.json': JSON.stringify({ ...BACKEND, rulesFrom: ['@demo/server'] }),
	'apps/api/package.json': JSON.stringify({ dependencies: { '@demo/server': 'workspace:*' } }),
	'apps/api/src/a.ts': "import { Tracker } from 'tracker-node'",
	'packages/server/package.json': JSON.stringify({
		name: '@demo/server',
		exports: { './analytics': { source: './src/analytics.ts', import: './dist/analytics.js' } },
	}),
	'packages/server/src/analytics.ts': 'export const captureError = () => 1',
	'packages/server/archkit.rules.json': rulesOf({
		...ANALYTICS,
		use: { entry: '@demo/server/analytics', names: ['captureError'] },
	}),
}

it('reads a package of the same monorepo from its source, before anything is built', () => {
	const root = createMonorepo(['packages/server'], WORKSPACES)
	expect(summary(packageRules(loadProject(path.join(root, 'apps/api'))))).toEqual([
		'packageRules/@demo/server/analytics src/a.ts:1',
	])
	expect(summary(packageRules(loadProject(root)))).toEqual(['skipped'])
})

it("doesn't take the rules of the checkout around this one", () => {
	const nested = Object.fromEntries(
		Object.entries(WORKSPACES).map(([file, text]) => [`worktrees/one/${file}`, text] as const),
	)
	const root = createMonorepo(['packages/server'], { ...WORKSPACES, ...nested, 'worktrees/one/.git': 'gitdir: x' })
	expect(summary(packageRules(loadProject(path.join(root, 'worktrees/one/apps/api'))))).toEqual([
		'packageRules/not-installed archkit.json:1',
	])
})

it.each([[FRONTEND], [LIBRARY], [BACKEND]])('is for those that name a package, not for %o alone', config => {
	const code = { 'src/a.ts': "import { Tracker } from 'tracker-node'" }
	expect(problems(code, config)).toEqual(['skipped'])
	expect(problems(code, { ...config, rulesFrom: ['@acme/server'] })).toEqual([
		'packageRules/@acme/server/analytics src/a.ts:1',
	])
})
