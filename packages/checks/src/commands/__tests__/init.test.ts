import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { expect, it } from 'vitest'

import { createFolder } from '../../testing/createProject.ts'
import { layoutFrom } from '../../testing/layoutFrom.ts'
import { INIT_OPTIONS, init, layoutOf } from '../init.ts'

const start = (root: string, command = '--backend') => init({ root, name: 'demo', layout: layoutFrom(command) })

/** The files init writes for these flags, without the ones every project gets. */
function written(command: string): string[] {
	const root = createFolder({})
	start(root, command)
	return spawnSync('find', ['.', '-type', 'f'], { cwd: root, encoding: 'utf8' })
		.stdout.split('\n')
		.filter(file =>
			/^\.\/(apps\/\w+\/|packages\/\w+\/)?(src\/(db|server|env)|drizzle|wrangler|vercel|archkit)/.test(file),
		)
		.map(file => file.slice(2))
		.sort()
}

const refusal = (command: string) => {
	const { values } = parseArgs({ args: command.split(' ').filter(Boolean), options: INIT_OPTIONS })
	const chosen = layoutOf(values)
	return chosen.status === 'refused' ? chosen.reason : null
}

it.each([
	['', 'Say what to start: --backend, --frontend, --waku, --library, or --monorepo with one or both apps.'],
	['--backend --frontend', 'A backend and a frontend together need --monorepo.'],
	['--monorepo', 'Say what the monorepo holds: --backend, --frontend or both.'],
	['--frontend --database', '--runtime and --database are for an app with a server: add --backend or --waku.'],
	['--frontend --runtime vercel', '--runtime and --database are for an app with a server: add --backend or --waku.'],
	['--runs-in server', '--runs-in is for a library: add --library.'],
	['--library', 'Say where the library runs: --runs-in anywhere, --runs-in server, --runs-in browser.'],
	[
		'--library --runs-in server --backend',
		'--library goes only with --runs-in and --name. In a monorepo, run it at the root for each library.',
	],
	[
		'--waku --backend',
		'--waku is one app with server and browser code, so it goes without --backend, --frontend and --monorepo.',
	],
	['--waku --runtime vercel', 'A Waku app runs on cloudflare, and "vercel" is not supported yet.'],
	[
		'--library --runs-in server --waku',
		'--library goes only with --runs-in and --name. In a monorepo, run it at the root for each library.',
	],
	['--backend --runtime workers', '"workers" is not a runtime. Use node, cloudflare, vercel.'],
])('refuses init %j', (command, reason) => {
	expect(refusal(command)).toBe(reason)
})

it('writes a backend without a database unless asked', () => {
	expect(written('--backend --runtime vercel')).toEqual([
		'archkit.json',
		'src/env.ts',
		'src/server.ts',
		'vercel.json',
	])
	expect(written('--backend --database')).toEqual([
		'archkit.json',
		'drizzle.config.ts',
		'src/db/connect.ts',
		'src/db/db.ts',
		'src/env.ts',
		'src/server.ts',
	])
})

it('puts DATABASE_URL in the env schema and example only with a database', () => {
	const without = createFolder({})
	start(without, '--backend --runtime cloudflare')
	const withDatabase = createFolder({})
	start(withDatabase, '--backend --runtime cloudflare --database')
	const read = (root: string, file: string) => readFileSync(path.join(root, file), 'utf8')
	expect(read(without, 'src/env.ts')).not.toMatch(/DATABASE_URL|\{\{/)
	expect(read(without, '.env.example')).not.toMatch(/DATABASE_URL|\{\{/)
	expect(read(withDatabase, 'src/env.ts')).toContain('\tDATABASE_URL: z.url(),\n')
	expect(read(withDatabase, '.env.example')).toMatch(/^DATABASE_URL=postgres:/)
	expect(JSON.parse(read(withDatabase, 'archkit.json'))).toMatchObject({ runtime: 'cloudflare', database: true })
	expect(JSON.parse(read(without, 'archkit.json'))).toEqual({
		kind: 'backend',
		runtime: 'cloudflare',
		database: false,
	})
})

it.each([
	['node', 'drizzle(url,'],
	['cloudflare', 'close: () => client.end()'],
	['vercel', 'attachDatabasePool(client)'],
])('connects to the database the way %s needs', (runtime, code) => {
	const root = createFolder({})
	start(root, `--backend --runtime ${runtime} --database`)
	expect(readFileSync(path.join(root, 'src/db/connect.ts'), 'utf8')).toContain(code)
})

it('writes only the apps a monorepo asks for, and always the contracts', () => {
	expect(written('--monorepo --backend --runtime vercel')).toEqual([
		'apps/api/archkit.json',
		'apps/api/src/env.ts',
		'apps/api/src/server.ts',
		'apps/api/vercel.json',
		'archkit.json',
		'packages/contracts/archkit.json',
	])
	expect(written('--monorepo --frontend')).toEqual([
		'apps/web/archkit.json',
		'apps/web/src/env.ts',
		'archkit.json',
		'packages/contracts/archkit.json',
	])
})

it.each(['--backend --runtime cloudflare', '--monorepo --backend --frontend'])(
	'writes every config in full, with nothing read from archkit, for %s',
	command => {
		const root = createFolder({})
		start(root, command)
		const files = spawnSync('git', ['grep', '--no-index', '-l', 'archkit/configs'], { cwd: root, encoding: 'utf8' })
		expect(files.stdout).toBe('')
		expect(existsSync(path.join(root, 'biome-plugins/growable-boolean.grit'))).toBe(true)
		const tsconfig = JSON.parse(
			readFileSync(
				path.join(root, command.includes('monorepo') ? 'apps/web/tsconfig.json' : 'tsconfig.json'),
				'utf8',
			),
		)
		expect(tsconfig).not.toHaveProperty('extends')
		expect(tsconfig.compilerOptions).toMatchObject({ strict: true, paths: { '@/*': ['./src/*'] } })
	},
)

/** Files that name one of these, apart from archkit.json, which says what the project has. */
const mentioning = (root: string, pattern: string) =>
	spawnSync('git', ['grep', '--no-index', '-il', '-E', pattern, '--', '.', ':!archkit.json'], {
		cwd: root,
		encoding: 'utf8',
	})
		.stdout.split('\n')
		.filter(Boolean)
const DATABASE = 'drizzle|postgres|pglite|squawk|neon'
const FRONTEND = 'react|playwright|tailwind|vite-plus|tsx|\\bcss\\b|axios'
const BACKEND = 'hono|cloudflare|wrangler|vercel'
const RUNTIMES = { node: 'node-server', cloudflare: 'cloudflare|wrangler|workers|dev\\.vars', vercel: 'vercel' }
/** What only a monorepo's root installs. */
const MONOREPO = 'sherif'
const without = (...patterns: string[]) => patterns.join('|')

it.each([
	['--backend', without(DATABASE, FRONTEND, MONOREPO, RUNTIMES.cloudflare, RUNTIMES.vercel)],
	['--backend --runtime cloudflare', without(DATABASE, FRONTEND, MONOREPO, RUNTIMES.node, RUNTIMES.vercel)],
	['--backend --runtime vercel', without(DATABASE, FRONTEND, MONOREPO, RUNTIMES.node, RUNTIMES.cloudflare)],
	['--frontend', without(DATABASE, BACKEND, MONOREPO)],
	['--waku', without(DATABASE, MONOREPO, 'node-server', 'vercel', 'vite-plus', 'axios')],
	['--monorepo --backend --runtime vercel', without(DATABASE, FRONTEND, RUNTIMES.node, RUNTIMES.cloudflare)],
	['--monorepo --backend --frontend', without(DATABASE, RUNTIMES.cloudflare, RUNTIMES.vercel)],
])('mentions nothing that the project does not have: %s', (command, pattern) => {
	const root = createFolder({})
	start(root, command)
	expect(mentioning(root, pattern)).toEqual([])
})

/** Config files in a folder that name one of these settings. */
const configsNaming = (root: string, folder: string, pattern: string) =>
	spawnSync(
		'git',
		[
			'grep',
			'--no-index',
			'-l',
			'-E',
			pattern,
			'--',
			'biome.json',
			'.fallowrc.json',
			'biome-plugins',
			'.prettierignore',
		],
		{ cwd: path.join(root, folder), encoding: 'utf8' },
	)
		.stdout.split('\n')
		.filter(Boolean)
const FRONTEND_ONLY = 'react-hook-form|axios|size-limit|vitest-browser-react|tailwind|jsxQuoteStyle|component'
const BACKEND_ONLY = 'hono|server\\.ts|/actions/'

it.each([
	['--backend', '.', FRONTEND_ONLY],
	['--frontend', '.', BACKEND_ONLY],
	['--monorepo --backend --frontend', 'apps/api', FRONTEND_ONLY],
	['--monorepo --backend --frontend', 'apps/web', BACKEND_ONLY],
])("keeps another app's settings out of the configs: %s, in %s", (command, folder, pattern) => {
	const root = createFolder({})
	start(root, command)
	expect(configsNaming(root, folder, pattern)).toEqual([])
})

it("gives a monorepo's root the settings of both apps", () => {
	const root = createFolder({})
	start(root, '--monorepo --backend --frontend')
	expect(configsNaming(root, '.', FRONTEND_ONLY)).toEqual([
		'biome-plugins/form-uses-react-hook-form.grit',
		'biome.json',
	])
	expect(configsNaming(root, '.', BACKEND_ONLY)).toEqual(['biome.json'])
})

it('gives a backend with a database its rules in every config', () => {
	const root = createFolder({})
	start(root, '--monorepo --backend --frontend --database')
	const files = mentioning(root, DATABASE)
	expect(files).toEqual(expect.arrayContaining(['.prettierignore', 'biome.json', 'apps/api/.fallowrc.json']))
	expect(files.filter(file => file.startsWith('apps/web/') || file.startsWith('packages/'))).toEqual([])
})

it('starts a project next to files that it does not need', () => {
	const root = createFolder({ 'NOTES.md': 'mine' })
	expect(start(root)).toMatchObject({ status: 'created' })
	expect(existsSync(path.join(root, 'src/server.ts'))).toBe(true)
})

it('replaces nothing: it names the files in the way and writes none', () => {
	const root = createFolder({ '.gitignore': 'mine', 'biome.json': '{}' })
	expect(start(root)).toEqual({
		status: 'refused',
		reason: expect.stringContaining('.gitignore, biome.json'),
	})
	expect(readFileSync(path.join(root, '.gitignore'), 'utf8')).toBe('mine')
	expect(existsSync(path.join(root, 'package.json'))).toBe(false)
})

it('looks inside the apps of a monorepo too', () => {
	const root = createFolder({ 'apps/api/tsconfig.json': '{}' })
	expect(start(root, '--monorepo --backend --frontend')).toMatchObject({
		reason: expect.stringContaining('apps/api/tsconfig.json'),
	})
	expect(existsSync(path.join(root, 'package.json'))).toBe(false)
})

it('refuses a folder that has code', () => {
	expect(start(createFolder({ 'src/index.ts': '' }))).toMatchObject({ status: 'refused' })
})

it('keeps local secrets out of git, but not the examples', () => {
	const root = createFolder({})
	start(root, '--monorepo --backend --frontend --runtime cloudflare')
	spawnSync('git', ['init', '-q'], { cwd: root })
	const secret = ['.env', '.env.local', '.env.production', '.dev.vars', '.dev.vars.staging', 'apps/api/.dev.vars']
	const args = ['check-ignore', ...secret, '.env.example', 'apps/web/.env.test']
	expect(spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout.trim().split('\n')).toEqual(secret)
})

it('writes the files that a package would lose under their real names', () => {
	const root = createFolder({})
	start(root)
	for (const file of ['.gitignore', '.yarnrc.yml', '.github/workflows/verify.yml']) {
		expect(existsSync(path.join(root, file)), file).toBe(true)
	}
	const stored = spawnSync(
		'find',
		['.', '-name', '_gitignore', '-o', '-name', '_yarnrc.yml', '-o', '-name', '_github'],
		{
			cwd: root,
			encoding: 'utf8',
		},
	).stdout
	expect(stored).toBe('')
})

it('keeps no template under a name that npm or yarn leave out of the package', () => {
	const templates = path.resolve(import.meta.dirname, '../../../templates')
	const dropped = spawnSync(
		'find',
		[
			templates,
			'(',
			'-name',
			'.gitignore',
			'-o',
			'-name',
			'.yarnrc.yml',
			'-o',
			'-name',
			'.github',
			'-o',
			'-name',
			'.npmrc',
			')',
		],
		{ encoding: 'utf8' },
	).stdout
	expect(dropped).toBe('')
})
