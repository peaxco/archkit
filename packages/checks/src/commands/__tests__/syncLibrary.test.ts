import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { checkLibraryDomains } from '../../checks/setup/fallowConfig.ts'
import { createFolder, WAKU } from '../../testing/createProject.ts'
import { layoutFrom } from '../../testing/layoutFrom.ts'
import { changed, read, run, setJson, started } from '../../testing/syncing.ts'
import { init } from '../init.ts'
import { describeSync } from '../sync.ts'

it('keeps the configs of each library current, and guards its domains once it has some', () => {
	const root = started('--monorepo --backend')
	init({ root, name: 'pricing', layout: layoutFrom('--library --runs-in anywhere') })
	expect(changed(root)).toEqual([])
	setJson(root, 'packages/pricing/tsconfig.json', ['compilerOptions', 'strict'], false)
	mkdirSync(path.join(root, 'packages/pricing/src/domains/tax'), { recursive: true })
	writeFileSync(path.join(root, 'packages/pricing/src/domains/tax/index.ts'), 'export type Tax = number\n')
	expect(changed(root)).toEqual(['updated packages/pricing/.fallowrc.json', 'updated packages/pricing/tsconfig.json'])
	expect(checkLibraryDomains(JSON.parse(read(root, 'packages/pricing/.fallowrc.json')))).toEqual([])
	expect(changed(root)).toEqual([])
})

/** A monorepo of another make, whose first package has moved to archkit: a library with a name and settings of its own. */
const moving = () => {
	const root = createFolder({
		'.git': '',
		'archkit.json': JSON.stringify({ kind: 'monorepo' }),
		'package.json': JSON.stringify({ name: 'shop', workspaces: ['packages/*'] }),
		'packages/old/package.json': JSON.stringify({ name: '@shop/old' }),
	})
	const library = path.join(root, 'packages/pricing')
	init({ root, name: 'pricing', layout: layoutFrom('--library --runs-in anywhere') })
	return { root, library }
}

it('syncs one library in its own folder, and writes nothing else in the repository', () => {
	const { root, library } = moving()
	const files = () => readdirSync(root, { recursive: true }).map(String).sort()
	const before = files()
	expect(changed(library, { check: true, overwrite: true })).toEqual([])
	setJson(library, 'tsconfig.json', ['compilerOptions', 'strict'], false)
	setJson(library, 'tsconfig.json', ['compilerOptions', 'noImplicitOverride'], true)
	setJson(library, '.fallowrc.json', ['mutation', 'minScore'], 10)
	setJson(library, '.fallowrc.json', ['ignoreDependencies'], ['ours'])
	setJson(library, 'package.json', ['devDependencies', 'vitest'], '^4.0.0')
	const own = {
		name: '@acme/prices',
		exports: { '.': { source: './src/index.ts', default: './dist/index.js' } },
		scripts: { build: 'tsc' },
		dependencies: { ours: '^1.0.0' },
	}
	for (const [key, value] of Object.entries(own)) {
		setJson(library, 'package.json', [key], value)
	}
	const keys = Object.keys(JSON.parse(read(library, 'package.json')))
	const updates = ['updated .fallowrc.json', 'updated package.json', 'updated tsconfig.json']
	expect(changed(library, { check: true }).sort()).toEqual(updates)
	expect(JSON.parse(read(library, 'tsconfig.json')).compilerOptions.strict).toBe(false)

	const result = run(library, { overwrite: true })
	expect(describeSync(result, { check: false, overwrite: true })).toMatchObject({
		text: expect.stringContaining('Next: yarn install, then yarn run -T archkit verify'),
		exitCode: 0,
	})
	expect(changed(library)).toEqual([])
	expect(files()).toEqual(before)
	expect(JSON.parse(read(library, 'tsconfig.json')).compilerOptions).toMatchObject({
		strict: true,
		noImplicitOverride: true,
	})
	expect(JSON.parse(read(library, '.fallowrc.json'))).toMatchObject({
		mutation: { minScore: 70 },
		ignoreDependencies: ['ours'],
	})
	const manifest = JSON.parse(read(library, 'package.json'))
	expect(manifest).toMatchObject(own)
	expect(Object.keys(manifest)).toEqual(keys)
	expect(manifest.devDependencies.vitest).not.toBe('^4.0.0')
})

it('raises only the tools of a library that is synced on its own, as the other packages keep their versions', () => {
	const { library } = moving()
	const dependencies = { zod: '^4.4.3', typescript: '^5.9.3' }
	const devDependencies = { wrangler: '^4.0.0', vite: '^8.0.0', '@vitest/browser-playwright': '^5.0.0' }
	setJson(library, 'package.json', ['dependencies'], dependencies)
	expect(changed(library)).toEqual([])
	setJson(library, 'package.json', ['devDependencies'], devDependencies)
	expect(changed(library)).toEqual(['updated package.json'])
	const manifest = JSON.parse(read(library, 'package.json'))
	expect(manifest.dependencies).toEqual(dependencies)
	expect(manifest.devDependencies).toEqual({
		wrangler: '^4.0.0',
		vite: expect.not.stringMatching(/^\^8\.0\.0$/),
		'@vitest/browser-playwright': expect.not.stringMatching(/^\^5\.0\.0$/),
	})
})

it.each([
	['anywhere', ['ES2022'], ['ES2022']],
	['browser', ['ES2022', 'DOM'], ['ES2022', 'DOM']],
	// setup refuses the DOM here, so archkit's own is put back beside it.
	['anywhere', ['DOM'], ['ES2024', 'DOM']],
])('keeps the "lib" of a library that runs %s when setup accepts it: %j', (runsIn, lib, expected) => {
	const root = started('--monorepo --backend')
	init({ root, name: 'pricing', layout: layoutFrom(`--library --runs-in ${runsIn}`) })
	const tsconfig = 'packages/pricing/tsconfig.json'
	setJson(root, tsconfig, ['compilerOptions', 'lib'], lib)
	setJson(root, tsconfig, ['compilerOptions', 'strict'], false)
	expect(changed(root)).toContain(`updated ${tsconfig}`)
	expect(JSON.parse(read(root, tsconfig)).compilerOptions).toMatchObject({ lib: expected, strict: true })
})

it('guards the domains of a library that is synced on its own', () => {
	const { library } = moving()
	mkdirSync(path.join(library, 'src/domains'))
	expect(changed(library)).toEqual(['updated .fallowrc.json'])
	expect(checkLibraryDomains(JSON.parse(read(library, '.fallowrc.json')))).toEqual([])
})

it('leaves a Waku app alone, whose files it does not know', () => {
	expect(run(createFolder({ 'archkit.json': JSON.stringify(WAKU) }))).toMatchObject({ status: 'refused' })
})

it('says at the root of such a monorepo how to sync each library', () => {
	const { root } = moving()
	expect(run(root)).toEqual({
		status: 'refused',
		reason: 'Neither apps/api nor apps/web has an archkit.json, so this is not a monorepo as init makes it, and sync only knows those. Sync each library in its own folder: cd <folder> && yarn run -T archkit sync. Here: packages/pricing.',
	})
	rmSync(path.join(root, 'packages/pricing/archkit.json'))
	expect(changed(root)[0]).toMatch(/sync only knows those\.$/)
})
