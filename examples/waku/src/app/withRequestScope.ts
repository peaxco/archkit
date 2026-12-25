import { requestNotFound, requestRedirect, requestRefresh } from 'waku/router/server'
import type { Context, MiddlewareHandler } from 'hono'

import { runInScope } from '@/lib/request/index.ts'

import { createCookies } from './createCookies.ts'
import { requireCaller } from './requireCaller.ts'
import type { createServices } from './createServices.ts'

/** Gives pages, server functions and routes what they need of the request, and closes it all once the answer is sent. */
export function withRequestScope(openServices: () => ReturnType<typeof createServices>): MiddlewareHandler {
	return async (c, next) => {
		const requestId = crypto.randomUUID()
		const { services, close } = await openServices()
		const log = services.log.child({ requestId })
		const { headers } = c.req.raw
		const cookies = createCookies(headers.get('Cookie') ?? '')
		const scope = {
			services: { ...services, log },
			headers,
			caller: () => requireCaller({ ...services, log }, cookies.get('session')),
			cookie: cookies.get,
			setCookie: cookies.set,
			refresh: requestRefresh,
			redirect: (to: string) => requestRedirect(to),
			notFound: requestNotFound,
		}
		try {
			await runInScope(scope, next)
			for (const line of cookies.finish()) {
				c.header('Set-Cookie', line, { append: true })
			}
			c.header('X-Request-Id', requestId)
			log.info({ method: c.req.method, path: c.req.path, status: c.res.status }, 'request')
		} finally {
			closeAfterAnswer(c, close)
		}
	}
}

/** Waku sends a page while it still renders, so a query can start after this function has returned. */
function closeAfterAnswer(c: Context, close: () => Promise<void>): void {
	const { body, status, headers } = c.res
	if (body === null) {
		c.executionCtx.waitUntil(close())
		return
	}
	const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
	// Also when the visitor leaves before the end.
	c.executionCtx.waitUntil(body.pipeTo(writable).then(close, close))
	c.res = undefined
	c.res = new Response(readable, { status, headers })
}
