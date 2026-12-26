import path from 'node:path'

import { readOwnJson } from '../lib/ownFiles.ts'
import { jsonObject, LIBRARY_DOMAINS, partsOf, toJsonText } from '../lib/sharedConfigs.ts'
import { notReachable } from '../utils/notReachable.ts'
import type { Part } from '../lib/sharedConfigs.ts'

import { inlineConfigs } from './inlineConfigs.ts'
import { backendTemplates, librariesOf, wakuAppsOf } from './layout.ts'
import { repoFiles } from './repoFiles.ts'
import { ownVersion, planFiles } from './templates.ts'
import { planWaku } from './wakuFiles.ts'
import type { Backend, Layout, Library, WakuApp } from './layout.ts'
import type { FilePlan } from './templates.ts'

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

/** The files of one Waku app in a monorepo, and none of the repository's own. */
export function wakuFiles(app: WakuApp, name: string, folder: string): FilePlan {
	return inlineConfigs(planWakuApp(app, name, folder), () => partsOf({ kind: 'waku', ...app }))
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

/** The parts of archkit's configs that a folder's configs get: its own, or everybody's at the repository root. */
function partsIn(layout: Layout, folder: string): Part[] {
	const { backend, frontend } = appParts(layout)
	const waku = new Map([...wakuAppsOf(layout)].map(([at, app]) => [at, partsOf({ kind: 'waku', ...app })]))
	const libraries = [...librariesOf(layout).values()].flatMap(({ runsIn }) => partsOf({ kind: 'library', runsIn }))
	const byFolder: Readonly<Record<string, Part[]>> = {
		'.': [...new Set([...backend, ...frontend, ...libraries, ...[...waku.values()].flat()])],
		'apps/api': backend,
		'apps/web': frontend,
	}
	return byFolder[folder] ?? waku.get(folder) ?? []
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
			return planWaku('repo', layout, { ...replacements, ...databaseLines(layout.database) })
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
				...[...layout.wakuApps].flatMap(([folder, app]) => [
					...planWakuApp(app, `@${name}/${path.posix.basename(folder)}`, folder),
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
			'{{modules}}': modulesFrom(folder),
		},
		folder,
	)
}

/** A Waku app as one package of a monorepo, with archkit's configs still named and not written out. */
function planWakuApp(app: WakuApp, name: string, folder: string): FilePlan {
	const replacements = {
		'{{workspace}}': name,
		'{{name}}': path.posix.basename(folder),
		'{{modules}}': modulesFrom(folder),
		...databaseLines(app.database),
	}
	return planWaku('workspace', app, replacements, folder)
}

/** Yarn puts the packages of every workspace at the top. */
function modulesFrom(folder: string): string {
	return `${path.posix.relative(folder, '.')}/node_modules`
}

function libraryTemplates({ runsIn }: Library): string[] {
	return ['library', ...(runsIn === 'browser' ? ['library-browser'] : [])]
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
