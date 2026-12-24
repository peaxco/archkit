/**
 * The folders a domain may have, and for each the folders of the same domain it may import from. index.ts types are always
 * allowed.
 */
type Matrix = Readonly<Record<string, readonly string[]>>

const BACKEND: Matrix = {
	routes: ['constants', 'types', 'schemas', 'utils', 'actions'],
	actions: ['constants', 'types', 'schemas', 'utils', 'models'],
	models: ['constants', 'types', 'schemas', 'utils'],
	schemas: ['constants', 'types'],
	utils: ['constants', 'types', 'schemas'],
	constants: ['types'],
	types: ['constants', 'schemas', 'models'],
}

const FRONTEND: Matrix = {
	features: ['constants', 'types', 'schemas', 'utils', 'api', 'state', 'hooks', 'components'],
	components: ['constants', 'types', 'schemas', 'utils'],
	hooks: ['constants', 'types', 'schemas', 'utils', 'api', 'state'],
	api: ['constants', 'types', 'schemas', 'utils'],
	state: ['constants', 'types', 'schemas', 'utils'],
	schemas: ['constants', 'types'],
	utils: ['constants', 'types', 'schemas'],
	constants: ['types'],
	types: ['constants', 'schemas'],
}

const CONTRACTS: Matrix = {
	schemas: ['constants'],
	errors: ['constants'],
	constants: [],
}

/** For a library that has domains, which it may do without. Nobody calls it over HTTP and it shows nothing. */
const LIBRARY: Matrix = {
	actions: ['constants', 'types', 'schemas', 'utils', 'models', 'api', 'state'],
	models: ['constants', 'types', 'schemas', 'utils'],
	api: ['constants', 'types', 'schemas', 'utils'],
	state: ['constants', 'types', 'schemas', 'utils'],
	schemas: ['constants', 'types'],
	utils: ['constants', 'types', 'schemas'],
	constants: ['types'],
	types: ['constants', 'schemas', 'models'],
}

export const MATRICES = { backend: BACKEND, frontend: FRONTEND, contracts: CONTRACTS, library: LIBRARY } as const

/**
 * Folders whose index.ts is a domain's public code, and the only ones that may use another domain's code. What a domain
 * lists in schemas/index.ts is public as well, for every folder that may use schemas.
 */
export const PUBLIC_CODE = {
	backend: 'actions',
	frontend: 'features',
	contracts: 'schemas',
	library: 'actions',
} as const
