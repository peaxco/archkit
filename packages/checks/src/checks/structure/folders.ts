import { MATRICES } from '../layers/matrix.ts'
import type { ProjectKind } from '../../lib/config.ts'

type Folders = {
	/** Folders a domain may have. */
	readonly domain: readonly string[]
	/** Folders that only make sense inside a domain, so src/<folder> is an error. */
	readonly domainOnly: readonly string[]
	/** Folder whose children are units (a feature, a route) with their own index.ts and tests. */
	readonly units: string
}

const BACKEND: Folders = {
	domain: Object.keys(MATRICES.backend),
	domainOnly: ['routes', 'actions', 'models', 'schemas', 'services', 'controllers', 'repositories'],
	units: 'routes',
}

const FRONTEND: Folders = {
	domain: Object.keys(MATRICES.frontend),
	domainOnly: ['features', 'api', 'state', 'schemas', 'stores', 'services', 'models'],
	units: 'features',
}

const CONTRACTS: Folders = {
	domain: Object.keys(MATRICES.contracts),
	domainOnly: ['schemas', 'errors'],
	units: '',
}

/** Outside src/domains its folders are its own, so src/schemas is fine. */
const LIBRARY: Folders = {
	domain: Object.keys(MATRICES.library),
	domainOnly: [],
	units: '',
}

export function foldersFor(kind: Exclude<ProjectKind, 'monorepo'>): Folders {
	return { backend: BACKEND, frontend: FRONTEND, contracts: CONTRACTS, library: LIBRARY }[kind]
}
