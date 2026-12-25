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

const FRONTEND_FEATURES = ['constants', 'types', 'schemas', 'utils', 'api', 'state', 'hooks', 'components']

const FRONTEND: Matrix = {
	features: FRONTEND_FEATURES,
	components: ['constants', 'types', 'schemas', 'utils'],
	hooks: ['constants', 'types', 'schemas', 'utils', 'api', 'state'],
	api: ['constants', 'types', 'schemas', 'utils'],
	state: ['constants', 'types', 'schemas', 'utils'],
	schemas: ['constants', 'types'],
	utils: ['constants', 'types', 'schemas'],
	constants: ['types'],
	types: ['constants', 'schemas'],
}

/**
 * A page puts things together, a server function and a route let somebody in, and upstream/ is to other services what
 * models/ is to the database. The rest is a frontend, which reaches the server only through server functions.
 */
const WAKU: Matrix = {
	pages: ['constants', 'types', 'schemas', 'utils', 'features', 'components', 'actions', 'upstream'],
	serverFunctions: ['constants', 'types', 'schemas', 'utils', 'actions', 'upstream'],
	routes: ['constants', 'types', 'schemas', 'utils', 'actions', 'upstream'],
	actions: ['constants', 'types', 'schemas', 'utils', 'models', 'upstream'],
	upstream: ['constants', 'types', 'schemas', 'utils'],
	models: ['constants', 'types', 'schemas', 'utils'],
	features: [...FRONTEND_FEATURES, 'serverFunctions'],
	components: ['constants', 'types', 'schemas', 'utils'],
	hooks: ['constants', 'types', 'schemas', 'utils', 'api', 'state', 'serverFunctions'],
	api: ['constants', 'types', 'schemas', 'utils'],
	state: ['constants', 'types', 'schemas', 'utils'],
	schemas: ['constants', 'types'],
	utils: ['constants', 'types', 'schemas'],
	constants: ['types'],
	types: ['constants', 'schemas', 'models'],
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

export const MATRICES = {
	backend: BACKEND,
	frontend: FRONTEND,
	waku: WAKU,
	contracts: CONTRACTS,
	library: LIBRARY,
} as const

/**
 * Folders whose index.ts is a domain's public code. What a domain lists in schemas/index.ts is public as well, for every
 * folder that may use schemas.
 */
export const PUBLIC_CODE: Readonly<Record<keyof typeof MATRICES, readonly string[]>> = {
	backend: ['actions'],
	frontend: ['features'],
	waku: ['actions', 'features'],
	contracts: ['schemas'],
	library: ['actions'],
}

/** The only folders that may use another domain's code, and which of its public code. */
export const ACROSS_DOMAINS: Readonly<Record<keyof typeof MATRICES, Matrix>> = {
	backend: { actions: ['actions'] },
	frontend: { features: ['features'] },
	// A page may show parts of several domains.
	waku: { actions: ['actions'], features: ['features'], pages: ['actions', 'features'] },
	contracts: { schemas: ['schemas'] },
	library: { actions: ['actions'] },
}
