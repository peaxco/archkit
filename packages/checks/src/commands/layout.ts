import { notReachable } from '../utils/notReachable.ts'
import type { Place } from '../lib/config.ts'

export const RUNTIMES = ['node', 'cloudflare', 'vercel'] as const

export type Runtime = (typeof RUNTIMES)[number]

export type Backend = { readonly runtime: Runtime; readonly database: boolean }

/** domains: whether it has a src/domains, whose domains fallow has to keep apart. */
export type Library = { readonly runsIn: Place; readonly domains: 'some' | 'none' }

export type WakuApp = { readonly database: boolean }

/** What init writes: one app or library, or a monorepo with contracts and one or both apps. */
export type Layout =
	| { readonly kind: 'backend'; readonly backend: Backend }
	| { readonly kind: 'frontend' }
	| ({ readonly kind: 'waku' } & WakuApp)
	| { readonly kind: 'library'; readonly library: Library }
	| {
			readonly kind: 'monorepo'
			readonly backend: Backend | null
			readonly frontend: boolean
			/** Those that are there already, by folder. init adds them one at a time. */
			readonly libraries: ReadonlyMap<string, Library>
			/** Those that are there already, by folder. A team adds them itself. */
			readonly wakuApps: ReadonlyMap<string, WakuApp>
	  }

export function librariesOf(layout: Layout): ReadonlyMap<string, Library> {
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

export function wakuAppsOf(layout: Layout): ReadonlyMap<string, WakuApp> {
	if (layout.kind === 'waku') {
		return new Map([['.', { database: layout.database }]])
	}
	return layout.kind === 'monorepo' ? layout.wakuApps : new Map()
}

/** Runtimes that connect to the database their own way: Cloudflare for each request, Vercel with a pool it closes. */
const OWN_CONNECTION: ReadonlySet<Runtime> = new Set(['cloudflare', 'vercel'])

/** The templates that a backend is made of, each on top of the ones before. */
export function backendTemplates({ runtime, database }: Backend): string[] {
	const connection = OWN_CONNECTION.has(runtime) ? [`backend-${runtime}-database`] : []
	return ['backend', `backend-${runtime}`, ...(database ? ['backend-database', ...connection] : [])]
}
