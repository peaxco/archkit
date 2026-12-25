import path from 'node:path'

import { readOwnJson } from '../lib/ownFiles.ts'
import { jsonObject, LIBRARY_DOMAINS, partsOf, toJsonText } from '../lib/sharedConfigs.ts'
import { notReachable } from '../utils/notReachable.ts'
import type { Place } from '../lib/config.ts'
import type { Part } from '../lib/sharedConfigs.ts'

import { inlineConfigs } from './inlineConfigs.ts'
import { ownVersion, planFiles } from './templates.ts'
import { planWaku } from './wakuFiles.ts'
import type { FilePlan } from './templates.ts'

export const RUNTIMES = ['node', 'cloudflare', 'vercel'] as const

type Runtime = (typeof RUNTIMES)[number]

export type Backend = { readonly runtime: Runtime; readonly database: boolean }

/** domains: whether it has a src/domains, whose domains fallow has to keep apart. */
export type Library = { readonly runsIn: Place; readonly domains: 'some' | 'none' }

/** What init writes: one app or library, or a monorepo with contracts and one or both apps. */
export type Layout =
	| { readonly kind: 'backend'; readonly backend: Backend }
	| { readonly kind: 'frontend' }
	| { readonly kind: 'waku'; readonly database: boolean }
	| { readonly kind: 'library'; readonly library: Library }
	| {
			readonly kind: 'monorepo'
			readonly backend: Backend | null
			readonly frontend: boolean
			/** Those that are there already, by folder. init adds them one at a time. */
			readonly libraries: ReadonlyMap<string, Library>
	  }

/** Every file init writes for this layout, with archkit's configs written out. sync compares a project with it. */
export function expectedFiles(layout: Layout, name: string): FilePlan {
	return withLibraryDomains(
		librariesOf(layout),
		inlineConfigs(planProject(layout, name), folder => partsIn(layout, folder)),
	)
}

/** The files of one library in a monorepo, and none of the repository's own. */
export function libraryFiles(library: Library, name: string, folder: string): FilePlan {
	return withLibraryDomains(new Map([[folder, library]]), inlineConfigs(planLibrary(library, name, folder)))
}

/** Only a library may do without domains, so only a library's config depends on whether it has some. */
function withLibraryDomains(libraries: ReadonlyMap<string, Library>, plan: FilePlan): FilePlan {
	const domains = jsonObject.parse(readOwnJson(LIBRARY_DOMAINS))
	return new Map(
		[...plan].map(([file, text]) => {
			const isGuarded =
				path.posix.basename(file) === '.fallowrc.json' &&
				libraries.get(path.posix.dirname(file))?.domains === 'some'
			return [file, isGuarded ? toJsonText({ ...jsonObject.parse(JSON.parse(text)), ...domains }) : text]
		}),
	)
}

function librariesOf(layout: Layout): ReadonlyMap<string, Library> {
	switch (layout.kind) {
		case 'library':
			return new Map([['.', layout.library]])
		case 'monorepo':
			return layout.libraries
		case 'backend':
		case 'frontend':
		case 'waku':
			return new Map()
		default:
			return notReachable(layout)
	}
}

/** The parts of archkit's configs that a folder's configs get: its own, or everybody's at the repository root. */
function partsIn(layout: Layout, folder: string): Part[] {
	if (layout.kind === 'waku') {
		return folder === '.' ? partsOf(layout) : []
	}
	const { backend, frontend } = appParts(layout)
	const libraries = [...librariesOf(layout).values()].flatMap(({ runsIn }) => partsOf({ kind: 'library', runsIn }))
	const byFolder: Readonly<Record<string, Part[]>> = {
		'.': [...new Set([...backend, ...frontend, ...libraries])],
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
		case 'library':
		case 'waku':
			return { backend: [], frontend: [] }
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

/** A new library has no end-to-end tests, and no Playwright until it gets the first one. */
const BROWSER_STEP_IF_USED = `            - name: Install Chrome for end-to-end tests
              run: if [ -f node_modules/playwright/cli.js ]; then node node_modules/playwright/cli.js install --with-deps chromium; fi
`

const BROWSER_IGNORES = 'test-results/\nplaywright-report/\n'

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

type RepoApp = Runtime | 'frontend' | 'browserLibrary'

const LINES_OF: Readonly<Record<RepoApp, Partial<Record<LineKey, string>>>> = {
	node: {},
	cloudflare: { ignores: '.wrangler/\n.dev.vars*\n', extensions: ',jsonc' },
	vercel: { ignores: '.vercel/\n' },
	frontend: {
		ignores: BROWSER_IGNORES,
		browserStep: BROWSER_STEP,
		reactEditors: EDITOR('typescriptreact') + EDITOR('javascriptreact'),
		cssEditor: EDITOR('css'),
		extensions: ',tsx,css',
	},
	browserLibrary: { ignores: BROWSER_IGNORES, browserStep: BROWSER_STEP_IF_USED },
}

function repoApps(layout: Layout): RepoApp[] {
	switch (layout.kind) {
		case 'backend':
			return [layout.backend.runtime]
		case 'frontend':
			return ['frontend']
		case 'waku':
			return ['cloudflare', 'frontend']
		case 'library':
			return browserLibrary(layout)
		case 'monorepo':
			return [
				...(layout.backend === null ? [] : [layout.backend.runtime]),
				// A frontend's lines do for the libraries beside it too.
				...(layout.frontend ? ['frontend' as const] : browserLibrary(layout)),
			]
		default:
			return notReachable(layout)
	}
}

function browserLibrary(layout: Layout): 'browserLibrary'[] {
	return [...librariesOf(layout).values()].some(({ runsIn }) => runsIn === 'browser') ? ['browserLibrary'] : []
}

/** What the repository's own files say, from the apps it has. */
function repoFiles(layout: Layout): Readonly<Record<string, string>> {
	const apps = repoApps(layout)
	return {
		'# {{drizzle}}\n': hasDatabase(layout) ? 'drizzle\n' : '',
		...Object.fromEntries(
			LINE_KEYS.map(key => [APP_LINES[key], apps.map(app => LINES_OF[app][key] ?? '').join('')]),
		),
	}
}

function hasDatabase(layout: Layout): boolean {
	return layout.kind === 'waku' ? layout.database : appParts(layout).backend.includes('database')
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
		case 'waku':
			return planWaku(backendTemplates({ runtime: 'cloudflare', database: layout.database }), layout.database, {
				...replacements,
				...databaseLines(layout.database),
			})
		case 'library':
			return planFiles(['repo', ...libraryTemplates(layout.library)], {
				...replacements,
				'{{runsIn}}': layout.library.runsIn,
			})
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
				...[...layout.libraries].flatMap(([folder, library]) => [
					...planLibrary(library, `@${name}/${path.posix.basename(folder)}`, folder),
				]),
			])
		}
		default:
			return notReachable(layout)
	}
}

/** A library as one package of a monorepo, with archkit's configs still named and not written out. */
function planLibrary(library: Library, name: string, folder: string): FilePlan {
	return planFiles(
		['workspace', ...libraryTemplates(library)],
		{
			'{{workspace}}': name,
			'{{runsIn}}': library.runsIn,
			'{{modules}}': `${path.posix.relative(folder, '.')}/node_modules`,
		},
		folder,
	)
}

function libraryTemplates({ runsIn }: Library): string[] {
	return ['library', ...(runsIn === 'browser' ? ['library-browser'] : [])]
}

/** Runtimes that connect to the database their own way: Cloudflare for each request, Vercel with a pool it closes. */
const OWN_CONNECTION: ReadonlySet<Runtime> = new Set(['cloudflare', 'vercel'])

function backendTemplates({ runtime, database }: Backend): string[] {
	const connection = OWN_CONNECTION.has(runtime) ? [`backend-${runtime}-database`] : []
	return ['backend', `backend-${runtime}`, ...(database ? ['backend-database', ...connection] : [])]
}

/** What differs between backends inside shared files: the runtime's name, and the lines of the database. */
function filled({ runtime, database }: Backend): Readonly<Record<string, string>> {
	return { '{{runtime}}': runtime, ...databaseLines(database) }
}

function databaseLines(database: boolean): Readonly<Record<string, string>> {
	return {
		'\t// {{databaseUrl}}\n': database ? '\tDATABASE_URL: z.url(),\n' : '',
		'# {{databaseUrl}}\n': database ? 'DATABASE_URL=postgres://postgres:postgres@localhost:5432/app\n' : '',
	}
}
