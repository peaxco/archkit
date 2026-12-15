import { Hono } from 'hono'
import { cors } from 'hono/cors'

import { commonError } from '#src/lib/errors/commonError.ts'
import type { Actor } from '#src/types/actor.ts'
import type { AppEnv } from '#src/types/appEnv.ts'
import type { Services } from '#src/types/services.ts'
import { describeActor } from '#src/utils/describeActor.ts'
import { handleError } from './handleError.ts'
import { mountRoutes } from './mountRoutes.ts'

type Authenticate = (request: Request) => Promise<Actor | null>

type Options = {
	readonly services: Services
	readonly authenticate: Authenticate
	/** The address of the web app. Browsers let no other site read our answers. */
	readonly webOrigin: string
}

export function createApp({ services, authenticate, webOrigin }: Options): Hono<AppEnv> {
	const app = new Hono<AppEnv>()

	app.use(async (c, next) => {
		const requestId = crypto.randomUUID()
		const log = services.log.child({ requestId })
		c.set('requestId', requestId)
		c.set('services', { ...services, log })
		c.header('X-Request-Id', requestId)
		await next()
		log.info({ method: c.req.method, path: c.req.path, status: c.res.status }, 'request')
	})
	// Before the sign-in: a browser first asks whether it may send a request, and doesn't say who is asking.
	app.use(cors({ origin: webOrigin, credentials: true, exposeHeaders: ['X-Request-Id'] }))
	app.onError(handleError)
	app.notFound(c => {
		const { code, status } = commonError('NOT_FOUND')
		return c.json({ code }, status)
	})
	app.get('/health', c => c.json({ status: 'ok' }))

	// Everything below needs a signed-in caller. What they may do is decided by each action.
	app.use(async (c, next) => {
		const actor = await authenticate(c.req.raw)
		if (actor === null) throw commonError('UNAUTHENTICATED')
		const before = c.get('services')
		c.set('actor', actor)
		c.set('services', { ...before, log: before.log.child({ actor: describeActor(actor) }) })
		await next()
	})
	mountRoutes(app)
	return app
}
