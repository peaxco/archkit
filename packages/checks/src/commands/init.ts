import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { hasConfig, loadConfig, PLACES } from '../lib/config.ts'
import { parseJson } from '../lib/parseJson.ts'
import { jsonObject, partsOf, toJsonText, withBiomeParts } from '../lib/sharedConfigs.ts'
import { isInWorkspaces, packageNames, repoRoot, scopeOf } from '../lib/workspace.ts'

import { RUNTIMES } from './layout.ts'
import { expectedFiles, libraryFiles } from './projectFiles.ts'
import { conflicts, writeFiles } from './templates.ts'
import type { Backend, Layout, Library } from './layout.ts'
import type { FilePlan } from './templates.ts'

/** init's flags, for parseArgs. */
export const INIT_OPTIONS = {
	backend: { type: 'boolean', default: false },
	frontend: { type: 'boolean', default: false },
	waku: { type: 'boolean', default: false },
	library: { type: 'boolean', default: false },
	monorepo: { type: 'boolean', default: false },
	database: { type: 'boolean', default: false },
	runtime: { type: 'string' },
	'runs-in': { type: 'string' },
} as const

/** The command line as given. runtime is undefined when nobody chose one. */
type InitFlags = {
	readonly backend: boolean
	readonly frontend: boolean
	readonly waku: boolean
	readonly library: boolean
	readonly monorepo: boolean
	readonly database: boolean
	readonly runtime?: string | undefined
	readonly 'runs-in'?: string | undefined
}

type Refusal = { readonly status: 'refused'; readonly reason: string }

type Chosen = { readonly status: 'chosen'; readonly layout: Layout }

/** What a new library needed in the biome.json of its monorepo. One with comments is for a person to change. */
type BiomeChange = 'same' | 'updated' | 'byHand'

type Created = {
	readonly status: 'created'
	readonly files: number
	/** The folder of a package that was added to a monorepo, or null for a new project. */
	readonly addedTo: string | null
	readonly biome: BiomeChange
}

type InitResult = Created | Refusal

export function layoutOf(flags: InitFlags): Chosen | Refusal {
	if (flags.library || flags['runs-in'] !== undefined) {
		return libraryLayout(flags)
	}
	if (flags.waku) {
		return wakuLayout(flags)
	}
	const backend = backendOf(flags)
	if (typeof backend === 'string') {
		return refused(backend)
	}
	if (flags.monorepo) {
		return backend === null && !flags.frontend
			? refused('Say what the monorepo holds: --backend, --frontend or both.')
			: chosen({ kind: 'monorepo', backend, frontend: flags.frontend, libraries: new Map(), wakuApps: new Map() })
	}
	if (backend !== null && flags.frontend) {
		return refused('A backend and a frontend together need --monorepo.')
	}
	if (backend !== null) {
		return chosen({ kind: 'backend', backend })
	}
	return flags.frontend
		? chosen({ kind: 'frontend' })
		: refused('Say what to start: --backend, --frontend, --waku, --library, or --monorepo with one or both apps.')
}

/** One app with both sides. It goes into a repository of its own for now. */
function wakuLayout({ backend, frontend, monorepo, database, runtime }: InitFlags): Chosen | Refusal {
	if (backend || frontend || monorepo) {
		return refused(
			'--waku is one app with server and browser code, so it goes without --backend, --frontend and --monorepo.',
		)
	}
	if (runtime !== undefined && runtime !== 'cloudflare') {
		return refused(`A Waku app runs on cloudflare, and "${runtime}" is not supported yet.`)
	}
	return chosen({ kind: 'waku', database })
}

function libraryLayout(flags: InitFlags): Chosen | Refusal {
	if (!flags.library) {
		return refused('--runs-in is for a library: add --library.')
	}
	if (
		flags.backend ||
		flags.frontend ||
		flags.waku ||
		flags.monorepo ||
		flags.database ||
		flags.runtime !== undefined
	) {
		return refused(
			'--library goes only with --runs-in and --name. In a monorepo, run it at the root for each library.',
		)
	}
	const runsIn = PLACES.find(place => place === flags['runs-in'])
	return runsIn === undefined
		? refused(`Say where the library runs: --runs-in ${PLACES.join(', --runs-in ')}.`)
		: chosen({ kind: 'library', library: { runsIn, domains: 'none' } })
}

/** null without --backend. A text says what is wrong. */
function backendOf({ backend, database, runtime }: InitFlags): Backend | null | string {
	if (!backend) {
		return database || runtime !== undefined
			? '--runtime and --database are for an app with a server: add --backend or --waku.'
			: null
	}
	const known = RUNTIMES.find(name => name === (runtime ?? 'node'))
	if (known === undefined) {
		return `"${runtime}" is not a runtime. Use ${RUNTIMES.join(', ')}.`
	}
	return { runtime: known, database }
}

type InitOptions = { readonly root: string; readonly name?: string | undefined; readonly layout: Layout }

export function init({ root, name: given, layout }: InitOptions): InitResult {
	const monorepo = repoRoot(root)
	if (layout.kind === 'library' && monorepo !== root) {
		return refused(`This folder is inside a monorepo. Run it at the root, ${monorepo}, with --name.`)
	}
	const isAdded = layout.kind === 'library' && hasConfig(root) && loadConfig(root).kind === 'monorepo'
	if (isAdded && given === undefined) {
		return refused('Say what the library is called: --name <kebab-case>.')
	}
	const name = given ?? path.basename(root)
	if (!/^[a-z][a-z0-9-]*$/.test(name)) {
		return refused(`"${name}" is not a name. Use kebab-case.`)
	}
	if (isAdded) {
		return addLibrary(root, name, layout.library)
	}
	if (existsSync(path.join(root, 'src'))) {
		return refused('There is already a src folder here. init only starts new projects.')
	}
	return create(root, expectedFiles(layout, name), null)
}

/**
 * In a monorepo, a library is one more package. The repository's own files stay as they are, except for biome.json: every
 * package shares it, and setup fails without what a library in a browser needs there.
 */
function addLibrary(root: string, name: string, library: Library): InitResult {
	const folder = `packages/${name}`
	if (!isInWorkspaces(root, folder)) {
		return refused(`Yarn would not see ${folder}: add "packages/*" to "workspaces" in package.json.`)
	}
	if (existsSync(path.join(root, folder))) {
		return refused(`There is already a ${folder} here. Nothing was written.`)
	}
	const names = packageNames(root)
	const scope = scopeOf(names.values())
	const fullName = scope === null ? name : `@${scope}/${name}`
	const taken = [...names].find(([, one]) => one === fullName)
	if (taken !== undefined) {
		return refused(
			`${taken[0]} is already called ${fullName}, and Yarn needs every name once. Nothing was written.`,
		)
	}
	const result = create(root, libraryFiles(library, fullName, folder), folder)
	return result.status === 'created' ? { ...result, biome: addToBiome(root, library) } : result
}

function addToBiome(root: string, { runsIn }: Library): BiomeChange {
	const file = path.join(root, 'biome.json')
	const parts = partsOf({ kind: 'library', runsIn })
	// setup reports a biome.json that is missing.
	if (parts.length === 0 || !existsSync(file)) {
		return 'same'
	}
	const own = jsonObject.safeParse(parseJson(readFileSync(file, 'utf8')))
	if (!own.success) {
		return 'byHand'
	}
	const next = withBiomeParts(own.data, parts)
	if (next === own.data) {
		return 'same'
	}
	writeFileSync(file, toJsonText(next))
	return 'updated'
}

function create(root: string, plan: FilePlan, addedTo: string | null): InitResult {
	const existing = conflicts(root, plan)
	if (existing.length > 0) {
		return refused(
			`These files are here already, and init would replace them: ${existing.join(', ')}. Nothing was written.`,
		)
	}
	return { status: 'created', files: writeFiles(root, plan).length, addedTo, biome: 'same' }
}

export function describeInit({ files, addedTo, biome }: Created): string {
	if (addedTo === null) {
		return `Created ${files} files. Next: git init, yarn install, yarn verify`
	}
	const created = `Created ${files} files in ${addedTo}`
	if (biome === 'byHand') {
		return `${created}. biome.json has comments or can't be read, so it was left as it is. Next: yarn install, yarn verify, which says what to add to biome.json`
	}
	return `${created}${biome === 'updated' ? ', and updated biome.json' : ''}. Next: yarn install, yarn verify`
}

function chosen(layout: Layout): Chosen {
	return { status: 'chosen', layout }
}

function refused(reason: string): Refusal {
	return { status: 'refused', reason }
}
