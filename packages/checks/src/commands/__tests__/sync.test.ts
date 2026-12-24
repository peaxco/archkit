import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, expect, it, vi } from 'vitest'

import { checkBiomeConfig } from '../../checks/setup/biomeConfig.ts'
import { checkLibraryDomains } from '../../checks/setup/fallowConfig.ts'
import { createFolder } from '../../testing/createProject.ts'
import { layoutFrom } from '../../testing/layoutFrom.ts'
import { init } from '../init.ts'
import { describeSync, sync } from '../sync.ts'

afterEach(() => {
	vi.unstubAllEnvs()
})

const started = (command: string) => {
	const root = createFolder({})
	init({ root, name: 'demo', layout: layoutFrom(command) })
	return root
}

const read = (root: string, file: string) => readFileSync(path.join(root, file), 'utf8')
const edit = (root: string, file: string, change: (text: string) => string) =>
	writeFileSync(path.join(root, file), change(read(root, file)))
/** Sets one value deep in a JSON file, making the objects on the way. */
const setJson = (root: string, file: string, at: readonly string[], value: unknown) =>
	edit(root, file, text => {
		const json = JSON.parse(text)
		const [last, ...way] = [...at].reverse()
		let node = json
		for (const key of way.reverse()) {
			node[key] ??= {}
			node = node[key]
		}
		node[last ?? ''] = value
		return `${JSON.stringify(json, null, '\t')}\n`
	})

const run = (root: string, options: { check?: boolean; overwrite?: boolean } = {}) =>
	sync(root, { check: options.check ?? false, overwrite: options.overwrite ?? false })

/** "added file" or "updated file" for each change; the reason when sync refused. */
const changed = (root: string, options: { check?: boolean; overwrite?: boolean } = {}) => {
	const result = run(root, options)
	if (result.status === 'refused') {
		return [result.reason]
	}
	return result.files.flatMap(({ file, outcome }) =>
		outcome.kind === 'added' || outcome.kind === 'updated' ? [`${outcome.kind} ${file}`] : [],
	)
}

it.each([
	'--backend --database',
	'--frontend',
	'--monorepo --backend --frontend',
	'--backend --runtime cloudflare',
	'--library --runs-in browser',
])('changes nothing in a project that init just made: %s', command => {
	expect(changed(started(command), { check: true })).toEqual([])
})

it("puts archkit's settings back, keeps the project's own, and passes setup after", () => {
	const root = started('--backend --database')
	setJson(root, 'biome.json', ['linter', 'rules', 'style', 'noEnum'], 'off')
	setJson(root, 'biome.json', ['linter', 'rules', 'performance', 'noBarrelFile'], 'error')
	rmSync(path.join(root, '.husky/pre-commit'))
	edit(root, 'commitlint.config.mjs', text => `${text}// changed\n`)
	expect(changed(root, { check: true })).toEqual([
		'added .husky/pre-commit',
		'updated biome.json',
		'updated commitlint.config.mjs',
	])
	expect(existsSync(path.join(root, '.husky/pre-commit'))).toBe(false)

	changed(root)
	const biome = JSON.parse(read(root, 'biome.json'))
	expect(biome.linter.rules.style.noEnum).not.toBe('off')
	expect(biome.linter.rules.performance.noBarrelFile).toBe('error')
	expect(checkBiomeConfig(biome, [], file => read(root, file), ['backend', 'database'])).toEqual([])
	expect(changed(root, { check: true })).toEqual([])
})

it('shows a hook the team changed, and replaces it only when asked', () => {
	const root = started('--frontend')
	edit(root, '.husky/pre-push', text => `${text}echo deploy\n`)
	const result = run(root)
	expect(result).toMatchObject({ files: [{ file: '.husky/pre-push', outcome: { kind: 'differs' } }] })
	expect(describeSync(result, { check: false, overwrite: false })).toMatchObject({
		text: expect.stringContaining('-echo deploy'),
		exitCode: 0,
	})
	expect(read(root, '.husky/pre-push')).toContain('echo deploy')

	expect(changed(root, { overwrite: true })).toEqual(['updated .husky/pre-push'])
	expect(read(root, '.husky/pre-push')).not.toContain('echo deploy')
})

it('compares with the diff of the system, not with one that lies around the temporary folder', () => {
	const root = started('--frontend')
	edit(root, '.husky/pre-push', text => `${text}echo deploy\n`)
	const shared = createFolder({ 'node_modules/.bin/diff': '#!/bin/sh\ntouch "$(dirname "$0")/ran"' })
	chmodSync(path.join(shared, 'node_modules/.bin/diff'), 0o755)
	mkdirSync(path.join(shared, 'tmp'))
	vi.stubEnv('TMPDIR', path.join(shared, 'tmp'))
	expect(run(root, { check: true })).toMatchObject({
		files: [{ outcome: { kind: 'differs', diff: expect.stringContaining('-echo deploy') } }],
	})
	expect(existsSync(path.join(shared, 'node_modules/.bin/ran'))).toBe(false)
})

it('raises a version lower than the tested one, and leaves a higher one and the rest alone', () => {
	const root = started('--backend')
	setJson(root, 'package.json', ['devDependencies', '@biomejs/biome'], '^2.0.0')
	setJson(root, 'package.json', ['devDependencies', 'husky'], '^99.0.0')
	const result = run(root)
	expect(result).toMatchObject({
		files: [{ file: 'package.json', outcome: { kind: 'updated', needsInstall: true } }],
	})
	expect(describeSync(result, { check: false, overwrite: false }).text).toContain('Next: yarn install')
	const { devDependencies } = JSON.parse(read(root, 'package.json'))
	expect(devDependencies['@biomejs/biome']).not.toBe('^2.0.0')
	expect(devDependencies['husky']).toBe('^99.0.0')
	expect(devDependencies['@peax/archkit']).toMatch(/^portal:/)
})

it("adds archkit's missing lines to an ignore file, after the project's", () => {
	const root = started('--backend')
	edit(root, '.gitignore', text => `${text.replace('node_modules/\n', '')}my-notes/\n`)
	changed(root)
	expect(read(root, '.gitignore')).toMatch(/my-notes\/\n# Added by archkit sync\nnode_modules\/\n$/)
})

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

it("restores a workspace's tsconfig in a monorepo", () => {
	const root = started('--monorepo --backend --frontend')
	setJson(root, 'apps/api/tsconfig.json', ['compilerOptions', 'strict'], false)
	expect(changed(root)).toEqual(['updated apps/api/tsconfig.json'])
	expect(JSON.parse(read(root, 'apps/api/tsconfig.json')).compilerOptions.strict).toBe(true)
})

it.each([
	['both', { module: 'ESNext', moduleResolution: 'Bundler' }],
	['one of them', { module: 'Preserve' }],
])("keeps the project's own module settings when it has %s", (_name, modules) => {
	const root = started('--backend')
	const { module, moduleResolution, ...others } = JSON.parse(read(root, 'tsconfig.json')).compilerOptions
	setJson(root, 'tsconfig.json', ['compilerOptions'], { ...others, ...modules })
	expect(changed(root)).toEqual([])
	setJson(root, 'tsconfig.json', ['compilerOptions'], { ...others, ...modules, strict: false })
	expect(changed(root)).toEqual(['updated tsconfig.json'])
	expect(JSON.parse(read(root, 'tsconfig.json')).compilerOptions).toEqual({ ...others, ...modules, strict: true })
	setJson(root, 'tsconfig.json', ['compilerOptions'], others)
	expect(changed(root)).toEqual(['updated tsconfig.json'])
	expect(JSON.parse(read(root, 'tsconfig.json')).compilerOptions).toMatchObject({ module, moduleResolution })
})

it.each([
	['apps/api', 'Run sync at the root of the repository.'],
	['packages/contracts', 'Run sync at the root of the repository.'],
])('refuses to run in %s of a monorepo', (folder, reason) => {
	const root = started('--monorepo --backend --frontend')
	writeFileSync(path.join(root, '.git'), '')
	expect(changed(path.join(root, folder))[0]).toContain(reason)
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

it('guards the domains of a library that is synced on its own', () => {
	const { library } = moving()
	mkdirSync(path.join(library, 'src/domains'))
	expect(changed(library)).toEqual(['updated .fallowrc.json'])
	expect(checkLibraryDomains(JSON.parse(read(library, '.fallowrc.json')))).toEqual([])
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

it('leaves a config it cannot read as it is, and says so', () => {
	const root = started('--frontend')
	writeFileSync(path.join(root, '.fallowrc.json'), '{ "rules": ')
	expect(run(root)).toMatchObject({ files: [{ file: '.fallowrc.json', outcome: { kind: 'unreadable' } }] })
	expect(read(root, '.fallowrc.json')).toBe('{ "rules": ')
})

it('keeps the comments of a config, and shows the changes to make by hand instead', () => {
	const root = started('--frontend')
	setJson(root, 'tsconfig.json', ['compilerOptions', 'strict'], false)
	edit(root, 'tsconfig.json', text => text.replace('"strict": false', '// the old SDK needs it\n\t\t"strict": false'))
	const before = read(root, 'tsconfig.json')
	const result = run(root)
	expect(result).toMatchObject({
		files: [
			{
				file: 'tsconfig.json',
				outcome: {
					kind: 'commented',
					diff: expect.stringMatching(/-\s*"strict": false,?\n\+\s*"strict": true/),
				},
			},
		],
	})
	expect(read(root, 'tsconfig.json')).toBe(before)
	expect(describeSync(result, { check: true, overwrite: false }).exitCode).toBe(1)
})

it("says nothing about a config with comments that has all of archkit's settings", () => {
	const root = started('--frontend')
	edit(root, 'tsconfig.json', text => `// ours, "with: a string" /* not a comment\n${text}`)
	expect(run(root)).toMatchObject({ files: [] })
})

it('exits with 1 under --check when something would change, and 0 when all is up to date', () => {
	const root = started('--frontend')
	expect(describeSync(run(root, { check: true }), { check: true, overwrite: false })).toEqual({
		text: "archkit's files are up to date.",
		exitCode: 0,
	})
	rmSync(path.join(root, '.prettierrc.json'))
	expect(describeSync(run(root, { check: true }), { check: true, overwrite: false })).toEqual({
		text: '  .prettierrc.json would be added',
		exitCode: 1,
	})
})
