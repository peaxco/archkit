import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { createFolder } from '../../testing/createProject.ts'
import { layoutFrom } from '../../testing/layoutFrom.ts'
import { init } from '../init.ts'

it('starts a library as a project of its own, with the DOM only for one in a browser', () => {
	const typesOf = (runsIn: string) => {
		const root = createFolder({})
		init({ root, name: 'demo', layout: layoutFrom(`--library --runs-in ${runsIn}`) })
		expect(JSON.parse(readFileSync(path.join(root, 'archkit.json'), 'utf8'))).toEqual({ kind: 'library', runsIn })
		return JSON.parse(readFileSync(path.join(root, 'tsconfig.json'), 'utf8')).compilerOptions.lib
	}
	expect(typesOf('anywhere')).toEqual(['ES2024'])
	expect(typesOf('browser')).toEqual(['ES2024', 'DOM', 'DOM.Iterable'])
})

const addPricing = (root: string, name?: string) =>
	init({ root, name, layout: layoutFrom('--library --runs-in anywhere') })

it('adds a library to a monorepo, under the scope of its packages, and touches nothing else', () => {
	const root = createFolder({})
	init({ root, name: 'demo', layout: layoutFrom('--monorepo --backend') })
	const files = () =>
		spawnSync('find', ['.', '-type', 'f'], { cwd: root, encoding: 'utf8' }).stdout.split('\n').sort()
	const before = files()
	expect(addPricing(root, 'pricing')).toMatchObject({ status: 'created', addedTo: 'packages/pricing' })
	expect(files().filter(file => !before.includes(file))).toEqual([
		'./packages/pricing/.fallowrc.json',
		'./packages/pricing/archkit.json',
		'./packages/pricing/package.json',
		'./packages/pricing/src/__tests__/clamp.test.ts',
		'./packages/pricing/src/clamp.ts',
		'./packages/pricing/src/index.ts',
		'./packages/pricing/tsconfig.json',
		'./packages/pricing/vitest.config.ts',
	])
	const manifest = JSON.parse(readFileSync(path.join(root, 'packages/pricing/package.json'), 'utf8'))
	expect(manifest).toMatchObject({ name: '@demo/pricing', exports: { '.': './src/index.ts' } })
})

it.each([
	['no name', ['packages/*'], undefined, 'Say what the library is called: --name <kebab-case>.'],
	['a folder that is there', ['packages/*'], 'old', 'There is already a packages/old here. Nothing was written.'],
	[
		'a folder that Yarn leaves out',
		['apps/*'],
		'pricing',
		'Yarn would not see packages/pricing: add "packages/*" to "workspaces" in package.json.',
	],
])('refuses to add a library with %s', (_name, workspaces, name, reason) => {
	const root = createFolder({
		'archkit.json': '{"kind":"monorepo"}',
		'package.json': JSON.stringify({ workspaces }),
		'packages/old/package.json': '{"name":"old"}',
	})
	expect(addPricing(root, name)).toEqual({ status: 'refused', reason })
})
