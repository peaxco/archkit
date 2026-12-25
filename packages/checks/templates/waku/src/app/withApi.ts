import type { Context, ExecutionContext, Hono, MiddlewareHandler } from 'hono'

/** Everything under /api goes to the routes, and the rest on to the pages. */
export function withApi(api: Pick<Hono, 'fetch'>): MiddlewareHandler {
	return async (c, next) => {
		if (c.req.path.startsWith('/api/')) {
			c.res = await api.fetch(c.req.raw, c.env, executionOf(c))
		} else {
			await next()
		}
	}
}

/** What waitUntil belongs to. Outside a Worker there is none, and Hono throws when it is asked for. */
function executionOf(c: Context): ExecutionContext | undefined {
	try {
		return c.executionCtx
	} catch {
		return undefined
	}
}
