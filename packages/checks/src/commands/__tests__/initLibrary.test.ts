import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { setup } from '../../checks/setup/setup.ts'
import { loadProject } from '../../lib/project.ts'
import { run as runTool } from '../../lib/run.ts'
import { createFolder } from '../../testing/createProject.ts'
import { layoutFrom } from '../../testing/layoutFrom.ts'
import { describeInit, init } from '../init.ts'
import { sync } from '../sync.ts'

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

it('gives a library the scope that the other packages have, and none when they have none', () => {
	const nameIn = (packages: string) => {
		const root = createFolder({
			'archkit.json': '{"kind":"monorepo"}',
			'package.json': '{"name":"root","workspaces":["./packages/*"]}',
			'packages/old/package.json': packages,
		})
		expect(addPricing(root, 'pricing')).toMatchObject({ status: 'created' })
		return JSON.parse(readFileSync(path.join(root, 'packages/pricing/package.json'), 'utf8')).name
	}
	expect(nameIn('{"name":"@shop/old"}')).toBe('@shop/pricing')
	expect(nameIn('{"name":"old"}')).toBe('pricing')
})

it('refuses a name that another package has', () => {
	const root = createFolder({
		'archkit.json': '{"kind":"monorepo"}',
		'package.json': '{"workspaces":["packages/*"]}',
		'packages/old/package.json': '{"name":"@shop/pricing"}',
	})
	expect(addPricing(root, 'pricing')).toEqual({
		status: 'refused',
		reason: 'packages/old is already called @shop/pricing, and Yarn needs every name once. Nothing was written.',
	})
})

it('refuses to start a repository inside a monorepo, and says where to run it', () => {
	const root = createFolder({ 'archkit.json': '{"kind":"monorepo"}', 'packages/two/.gitkeep': '' })
	expect(addPricing(path.join(root, 'packages/two'))).toEqual({
		status: 'refused',
		reason: `This folder is inside a monorepo. Run it at the root, ${root}, with --name.`,
	})
})

it('runs the tests that its rules allow, with JSX too', () => {
	const root = createFolder({})
	init({ root, name: 'demo', layout: layoutFrom('--library --runs-in browser') })
	const config = readFileSync(path.join(root, 'vitest.config.ts'), 'utf8')
	const include = /include: \['(.+)'\]/.exec(config)?.[1] ?? ''
	expect(path.matchesGlob('src/__tests__/banner.test.tsx', include)).toBe(true)
	expect(path.matchesGlob('src/money/__tests__/price.test.ts', include)).toBe(true)
})

const readIn = (root: string, file: string) => readFileSync(path.join(root, file), 'utf8')
const STEP = 'Install Chrome for end-to-end tests'

it('gets a browser in CI, and ignores what its tests write, only when it runs in one', () => {
	const filesOf = (runsIn: string) => {
		const root = createFolder({})
		init({ root, name: 'demo', layout: layoutFrom(`--library --runs-in ${runsIn}`) })
		return [readIn(root, '.github/workflows/verify.yml'), readIn(root, '.gitignore')]
	}
	expect(filesOf('browser')).toEqual([
		expect.stringContaining(STEP),
		expect.stringContaining('test-results/\nplaywright-report/\n'),
	])
	expect(filesOf('server').join('')).not.toMatch(/playwright|# \{\{/i)
})

it("has Storybook's files in Biome's config only when it runs in a browser", () => {
	const biomeOf = (runsIn: string) => {
		const root = createFolder({})
		init({ root, name: 'demo', layout: layoutFrom(`--library --runs-in ${runsIn}`) })
		return readIn(root, 'biome.json')
	}
	expect(biomeOf('browser')).toContain('.storybook/')
	expect(biomeOf('anywhere')).not.toContain('.storybook/')
	expect(biomeOf('server')).not.toContain('.storybook/')
})

it("adds what a library in a browser needs to the monorepo's biome.json, and no other library touches it", () => {
	const root = createFolder({})
	init({ root, name: 'demo', layout: layoutFrom('--monorepo --backend') })
	const add = (name: string, runsIn: string) =>
		init({ root, name, layout: layoutFrom(`--library --runs-in ${runsIn}`) })
	const before = readIn(root, 'biome.json')
	expect(add('pricing', 'anywhere')).toMatchObject({ status: 'created', biome: 'same' })
	expect(readIn(root, 'biome.json')).toBe(before)

	expect(add('widget', 'browser')).toMatchObject({ status: 'created', biome: 'updated' })
	const after = readIn(root, 'biome.json')
	expect(after).toContain('.storybook/')
	const result = setup(loadProject(root))
	expect(result.status === 'failed' ? result.findings.filter(({ rule }) => rule === 'setup/biome') : []).toEqual([])
	expect(add('banner', 'browser')).toMatchObject({ status: 'created', biome: 'same' })
	expect(readIn(root, 'biome.json')).toBe(after)
})

it.each([
	[
		'adds only that to a config of the team',
		'{"linter":{"enabled":true}}',
		'updated',
		', and updated biome.json. Next',
	],
	['leaves one with comments to a person', '// ours\n{"linter":{"enabled":true}}', 'byHand', 'add to biome.json'],
	['makes none where there is none', null, 'same', 'in packages/widget. Next'],
])('%s, and says so', (_name, own, biome, said) => {
	const root = createFolder({
		'archkit.json': '{"kind":"monorepo"}',
		'package.json': '{"workspaces":["packages/*"]}',
		...(own === null ? {} : { 'biome.json': own }),
	})
	const result = init({ root, name: 'widget', layout: layoutFrom('--library --runs-in browser') })
	expect(result).toMatchObject({ status: 'created', biome })
	expect(result.status === 'created' ? describeInit(result) : '').toContain(said)
	const file = path.join(root, 'biome.json')
	const text = existsSync(file) ? readFileSync(file, 'utf8') : null
	if (biome === 'updated') {
		expect(JSON.parse(text ?? '')).toEqual({ linter: { enabled: true }, overrides: [expect.anything()] })
	} else {
		expect(text).toBe(own)
	}
})

it('lets sync add it when a library comes to run in a browser later', () => {
	const root = createFolder({})
	init({ root, name: 'demo', layout: layoutFrom('--monorepo --backend') })
	addPricing(root, 'pricing')
	writeFileSync(path.join(root, 'packages/pricing/archkit.json'), '{ "kind": "library", "runsIn": "browser" }\n')
	sync(root, { check: false, overwrite: false })
	expect(readIn(root, 'biome.json')).toContain('.storybook/')
})

it('installs a browser only once the library has Playwright', () => {
	const root = createFolder({})
	init({ root, name: 'demo', layout: layoutFrom('--library --runs-in browser') })
	const command = /run: (if \[.+; fi)$/m.exec(readIn(root, '.github/workflows/verify.yml'))?.[1] ?? 'exit 9'
	const run = () => spawnSync('sh', ['-c', command], { cwd: root, encoding: 'utf8' })
	expect(run()).toMatchObject({ status: 0, stdout: '' })
	mkdirSync(path.join(root, 'node_modules/playwright'), { recursive: true })
	writeFileSync(path.join(root, 'node_modules/playwright/cli.js'), "console.info(process.argv.slice(2).join(' '))")
	expect(run()).toMatchObject({ status: 0, stdout: 'install --with-deps chromium\n' })
})

it('lets sync give the browser to a monorepo without a frontend, and nothing twice to one that has it', () => {
	const outcomes = (apps: string) => {
		const root = createFolder({})
		init({ root, name: 'demo', layout: layoutFrom(`--monorepo ${apps}`) })
		init({ root, name: 'widget', layout: layoutFrom('--library --runs-in browser') })
		const result = sync(root, { check: false, overwrite: true })
		const steps = readIn(root, '.github/workflows/verify.yml').split(STEP).length - 1
		return [result.status === 'synced' ? result.files.map(({ file }) => file) : [], steps]
	}
	expect(outcomes('--backend')).toEqual([['.github/workflows/verify.yml', '.gitignore'], 1])
	expect(outcomes('--backend --frontend')).toEqual([[], 1])
})

it("starts fallow at a library's end-to-end tests, so that it doesn't call them unused", () => {
	const root = createFolder({})
	init({ root, name: 'demo', layout: layoutFrom('--library --runs-in browser') })
	const test = 'src/__tests__/open.e2e.ts'
	writeFileSync(path.join(root, test), "import { clamp } from '../clamp.ts'\nclamp(1, 0, 1)\n")
	const unused = () => {
		const result = runTool(root, 'fallow', ['dead-code', '--unused-files', '--format', 'compact', '--quiet'])
		return result.status === 'finished' ? result.output : ''
	}
	expect(unused()).not.toContain(test)
	writeFileSync(path.join(root, '.fallowrc.json'), '{}')
	expect(unused()).toContain(test)
})
