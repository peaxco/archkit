import { AsyncLocalStorage } from 'node:async_hooks'

import type { Caller } from '@/types/caller.ts'
import type { Services } from '@/types/services.ts'

export type CookieSettings = { readonly maxAge?: number; readonly path?: string; readonly sameSite?: 'Lax' | 'Strict' }

/** What a page, a server function or a route may know and do about its request. */
export type RequestScope = {
	readonly services: Services
	readonly headers: Headers
	/** Who is signed in. Throws UNAUTHENTICATED when nobody is. */
	readonly caller: () => Promise<Caller>
	readonly cookie: (name: string) => string | undefined
	/** Only before the answer starts, so in a server function or a route. A maxAge of 0 removes the cookie. */
	readonly setCookie: (name: string, value: string, settings?: CookieSettings) => void
	/** In a server function: renders the page again, with what has changed. */
	readonly refresh: () => void
	/** Doesn't end the function: return after it. Never pass on an address that a visitor sent. */
	readonly redirect: (to: string) => void
	/** Doesn't end the function: return after it. */
	readonly notFound: () => void
}

const storage = new AsyncLocalStorage<RequestScope>()

/** src/app does this for each request, and a test for the code it tries. */
export function runInScope<Result>(scope: RequestScope, work: () => Result): Result {
	return storage.run(scope, work)
}

export function requestScope(): RequestScope {
	const scope = storage.getStore()
	if (scope === undefined) {
		throw new Error(
			'There is no request here. The build makes a static page, so a page that needs the request is dynamic: render: "dynamic" in src/router.ts.',
		)
	}
	return scope
}
