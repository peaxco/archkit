import type { MiddlewareHandler } from 'hono'

import { createApi } from './createApi.ts'

/** Everything under /api goes to the routes, and the rest on to the pages. */
export function withApi(): MiddlewareHandler {
	const api = createApi()
	return async (c, next) => {
		if (c.req.path.startsWith('/api/')) {
			c.res = await api.fetch(c.req.raw)
		} else {
			await next()
		}
	}
}
