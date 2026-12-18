import { existsSync } from 'node:fs'
import path from 'node:path'

import { partsOf } from '../lib/sharedConfigs.ts'
import { notReachable } from '../utils/notReachable.ts'
import type { Part } from '../lib/sharedConfigs.ts'

import { inlineConfigs } from './inlineConfigs.ts'
import { conflicts, ownVersion, planFiles, writeFiles } from './templates.ts'
import type { FilePlan } from './templates.ts'

const RUNTIMES = ['node', 'cloudflare', 'vercel'] as const

type Runtime = (typeof RUNTIMES)[number]

type Backend = { readonly runtime: Runtime; readonly database: boolean }

/** What init writes: one app, or a monorepo with contracts and one or both apps. */
export type Layout =
	| { readonly kind: 'backend'; readonly backend: Backend }
	| { readonly kind: 'frontend' }
	| { readonly kind: 'monorepo'; readonly backend: Backend | null; readonly frontend: boolean }

/** init's flags, for parseArgs. */
export const INIT_OPTIONS = {
	backend: { type: 'boolean', default: false },
	frontend: { type: 'boolean', default: false },
	monorepo: { type: 'boolean', default: false },
	database: { type: 'boolean', default: false },
	runtime: { type: 'string' },
} as const

/** The command line as given. runtime is undefined when nobody chose one. */
type InitFlags = {
	readonly backend: boolean
	readonly frontend: boolean
	readonly monorepo: boolean
	readonly database: boolean
	readonly runtime?: string | undefined
}

type Refusal = { readonly status: 'refused'; readonly reason: string }

type Chosen = { readonly status: 'chosen'; readonly layout: Layout }

type InitResult = { readonly status: 'created'; readonly files: number } | Refusal

export function layoutOf(flags: InitFlags): Chosen | Refusal {
	const backend = backendOf(flags)
	if (typeof backend === 'string') {
		return refused(backend)
	}
	if (flags.monorepo) {
		return backend === null && !flags.frontend
			? refused('Say what the monorepo holds: --backend, --frontend or both.')
			: chosen({ kind: 'monorepo', backend, frontend: flags.frontend })
	}
	if (backend !== null && flags.frontend) {
		return refused('A backend and a frontend together need --monorepo.')
	}
	if (backend !== null) {
		return chosen({ kind: 'backend', backend })
	}
	return flags.frontend
		? chosen({ kind: 'frontend' })
		: refused('Say what to start: --backend, --frontend, or --monorepo with one or both.')
}

/** null without --backend. A text says what is wrong. */
function backendOf({ backend, database, runtime }: InitFlags): Backend | null | string {
	if (!backend) {
		return database || runtime !== undefined ? '--runtime and --database are for a backend: add --backend.' : null
	}
	const known = RUNTIMES.find(name => name === (runtime ?? 'node'))
	if (known === undefined) {
		return `"${runtime}" is not a runtime. Use ${RUNTIMES.join(', ')}.`
	}
	return { runtime: known, database }
}

export function init({ root, name, layout }: { root: string; name: string; layout: Layout }): InitResult {
	if (!/^[a-z][a-z0-9-]*$/.test(name)) {
		return refused(`"${name}" is not a name. Use kebab-case.`)
	}
	if (existsSync(path.join(root, 'src'))) {
		return refused('There is already a src folder here. init only starts new projects.')
	}
	const plan = expectedFiles(layout, name)
	const existing = conflicts(root, plan)
	if (existing.length > 0) {
		return refused(
			`These files are here already, and init would replace them: ${existing.join(', ')}. Nothing was written.`,
		)
	}
	return { status: 'created', files: writeFiles(root, plan).length }
}

/** Every file init writes for this layout, with archkit's configs written out. sync compares a project with it. */
export function expectedFiles(layout: Layout, name: string): FilePlan {
	return inlineConfigs(planProject(layout, name), folder => partsIn(layout, folder))
}

/** The parts of archkit's configs that a folder's configs get: its own app's, or every app's at the repository root. */
function partsIn(layout: Layout, folder: string): Part[] {
	const { backend, frontend } = appParts(layout)
	const byFolder: Readonly<Record<string, Part[]>> = {
		'.': [...backend, ...frontend],
		'apps/api': backend,
		'apps/web': frontend,
	}
	return byFolder[folder] ?? []
}

type AppParts = { readonly backend: Part[]; readonly frontend: Part[] }

function appParts(layout: Layout): AppParts {
	const backend = (chosen: Backend | null) =>
		chosen === null ? [] : partsOf({ kind: 'backend', database: chosen.database })
	switch (layout.kind) {
		case 'backend':
			return { backend: backend(layout.backend), frontend: [] }
		case 'frontend':
			return { backend: [], frontend: partsOf({ kind: 'frontend' }) }
		case 'monorepo':
			return { backend: backend(layout.backend), frontend: layout.frontend ? partsOf({ kind: 'frontend' }) : [] }
		default:
			return notReachable(layout)
	}
}

const EDITOR = (language: string) => `\t"[${language}]": {\n\t\t"editor.defaultFormatter": "biomejs.biome"\n\t},\n`

/** In a monorepo Playwright is at the top, and "yarn playwright" works only inside the app that asks for it. */
const BROWSER_STEP = `            - name: Install Chrome for end-to-end tests
              run: node node_modules/playwright/cli.js install --with-deps chromium
`

/** Where the repository's own files name an app: a runtime's local files, a frontend's browser tests and file types. */
const APP_LINES: Readonly<Record<LineKey, string>> = {
	ignores: '# {{appIgnores}}\n',
	browserStep: '            # {{browserStep}}\n',
	reactEditors: '\t// {{reactEditors}}\n',
	cssEditor: '\t// {{cssEditor}}\n',
	extensions: '{{lintedExtensions}}',
}
const LINE_KEYS = ['ignores', 'browserStep', 'reactEditors', 'cssEditor', 'extensions'] as const
type LineKey = (typeof LINE_KEYS)[number]

type RepoApp = Runtime | 'frontend'

const LINES_OF: Readonly<Record<RepoApp, Partial<Record<LineKey, string>>>> = {
	node: {},
	cloudflare: { ignores: '.wrangler/\n.dev.vars*\n', extensions: ',jsonc' },
	vercel: { ignores: '.vercel/\n' },
	frontend: {
		ignores: 'test-results/\nplaywright-report/\n',
		browserStep: BROWSER_STEP,
		reactEditors: EDITOR('typescriptreact') + EDITOR('javascriptreact'),
		cssEditor: EDITOR('css'),
		extensions: ',tsx,css',
	},
}

function repoApps(layout: Layout): RepoApp[] {
	switch (layout.kind) {
		case 'backend':
			return [layout.backend.runtime]
		case 'frontend':
			return ['frontend']
		case 'monorepo':
			return [
				...(layout.backend === null ? [] : [layout.backend.runtime]),
				...(layout.frontend ? ['frontend' as const] : []),
			]
		default:
			return notReachable(layout)
	}
}

/** What the repository's own files say, from the apps it has. */
function repoFiles(layout: Layout): Readonly<Record<string, string>> {
	const apps = repoApps(layout)
	return {
		'# {{drizzle}}\n': appParts(layout).backend.includes('database') ? 'drizzle\n' : '',
		...Object.fromEntries(
			LINE_KEYS.map(key => [APP_LINES[key], apps.map(app => LINES_OF[app][key] ?? '').join('')]),
		),
	}
}

function planProject(layout: Layout, name: string): FilePlan {
	const replacements = {
		'{{name}}': name,
		...repoFiles(layout),
		// The formatter would put spaces into braces inside JSX.
		__name__: name,
		'{{archkit}}': ownVersion(),
		'{{modules}}': './node_modules',
	}
	switch (layout.kind) {
		case 'backend':
			return planFiles(['repo', ...backendTemplates(layout.backend)], {
				...replacements,
				...filled(layout.backend),
			})
		case 'frontend':
			return planFiles(['repo', 'frontend'], replacements)
		case 'monorepo': {
			const hoisted = { ...replacements, '{{modules}}': '../../node_modules' }
			const app = (
				folder: string,
				templates: readonly string[],
				extra: Readonly<Record<string, string>> = {},
			) => {
				const workspace = `@${name}/${path.basename(folder)}`
				return planFiles(
					['workspace', ...templates],
					{ ...hoisted, ...extra, '{{workspace}}': workspace },
					folder,
				)
			}
			const { backend, frontend } = layout
			const api =
				backend === null
					? []
					: app('apps/api', [...backendTemplates(backend), 'monorepo-backend'], filled(backend))
			return new Map([
				...planFiles(['repo', 'monorepo'], replacements),
				...planFiles(['contracts'], hoisted, 'packages/contracts'),
				...api,
				...(frontend ? app('apps/web', ['frontend', 'monorepo-frontend']) : []),
			])
		}
		default:
			return notReachable(layout)
	}
}

/** Runtimes that connect to the database their own way: Cloudflare for each request, Vercel with a pool it closes. */
const OWN_CONNECTION: ReadonlySet<Runtime> = new Set(['cloudflare', 'vercel'])

function backendTemplates({ runtime, database }: Backend): string[] {
	const connection = OWN_CONNECTION.has(runtime) ? [`backend-${runtime}-database`] : []
	return ['backend', `backend-${runtime}`, ...(database ? ['backend-database', ...connection] : [])]
}

/** What differs between backends inside shared files: the runtime's name, and the lines of the database. */
function filled({ runtime, database }: Backend): Readonly<Record<string, string>> {
	return {
		'{{runtime}}': runtime,
		'\t// {{databaseUrl}}\n': database ? '\tDATABASE_URL: z.url(),\n' : '',
		'# {{databaseUrl}}\n': database ? 'DATABASE_URL=postgres://postgres:postgres@localhost:5432/app\n' : '',
	}
}

function chosen(layout: Layout): Chosen {
	return { status: 'chosen', layout }
}

function refused(reason: string): Refusal {
	return { status: 'refused', reason }
}
