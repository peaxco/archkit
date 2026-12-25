import { parse, serialize } from 'hono/utils/cookie'

import type { CookieSettings } from '@/lib/request/index.ts'

type Cookies = {
	readonly get: (name: string) => string | undefined
	readonly set: (name: string, value: string, settings?: CookieSettings) => void
	/** The Set-Cookie lines of the answer. After this it is too late for another one. */
	readonly finish: () => readonly string[]
}

/**
 * The cookies of one request, with those set since on top: after a server function signs somebody in, Waku renders the page
 * again in the same request, and the page has to see who that is.
 */
export function createCookies(header: string): Cookies {
	const received = parse(header)
	const changed = new Map<string, { readonly value: string | undefined; readonly line: string }>()
	let isSent = false
	return {
		get: name => (changed.has(name) ? changed.get(name)?.value : received[name]),
		set: (name, value, settings) => {
			if (isSent) {
				throw new Error(`The answer is on its way already, so it can't set the cookie ${name} any more.`)
			}
			const line = serialize(name, value, {
				path: '/',
				httpOnly: true,
				secure: true,
				sameSite: 'Lax',
				...settings,
			})
			changed.set(name, { value: settings?.maxAge === 0 ? undefined : value, line })
		},
		finish: () => {
			isSent = true
			return [...changed.values()].map(({ line }) => line)
		},
	}
}
