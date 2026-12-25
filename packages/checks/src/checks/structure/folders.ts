import { MATRICES } from '../layers/matrix.ts'
import type { ProjectKind } from '../../lib/config.ts'

type Folders = {
	/** Folders a domain may have. */
	readonly domain: readonly string[]
	/** Folders that only make sense inside a domain, so src/<folder> is an error. */
	readonly domainOnly: readonly string[]
	/** Folders whose children are units (a feature, a route) with their own index.ts and tests. */
	readonly units: readonly string[]
	/** All that src/ may hold beside the domains, or null when a project may add folders of its own. */
	readonly source: readonly string[] | null
}

const BACKEND: Folders = {
	domain: Object.keys(MATRICES.backend),
	domainOnly: ['routes', 'actions', 'models', 'schemas', 'services', 'controllers', 'repositories'],
	units: ['routes'],
	source: null,
}

const FRONTEND: Folders = {
	domain: Object.keys(MATRICES.frontend),
	domainOnly: ['features', 'api', 'state', 'schemas', 'stores', 'services', 'models'],
	units: ['features'],
	source: null,
}

/** Waku itself knows some folders in src/, such as pages/, and an app soon has code for both sides beside the domains. */
const WAKU: Folders = {
	domain: Object.keys(MATRICES.waku),
	domainOnly: Object.keys(MATRICES.waku).filter(folder => !['constants', 'types', 'utils'].includes(folder)),
	units: ['pages', 'features', 'routes', 'serverFunctions'],
	source: [
		...['app', 'db', 'domains', 'lib', 'testing', 'types', 'utils'],
		...['env.ts', 'publicEnv.ts', 'router.ts', 'waku.client.tsx', 'waku.server.ts'],
	],
}

const CONTRACTS: Folders = {
	domain: Object.keys(MATRICES.contracts),
	domainOnly: ['schemas', 'errors'],
	units: [],
	source: null,
}

/** Outside src/domains its folders are its own, so src/schemas is fine. */
const LIBRARY: Folders = {
	domain: Object.keys(MATRICES.library),
	domainOnly: [],
	units: [],
	source: null,
}

export function foldersFor(kind: Exclude<ProjectKind, 'monorepo'>): Folders {
	return { backend: BACKEND, frontend: FRONTEND, waku: WAKU, contracts: CONTRACTS, library: LIBRARY }[kind]
}
