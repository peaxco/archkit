import { Hono } from 'hono'
import { cors } from 'hono/cors'

import { commonError } from '@/lib/errors/commonError.ts'
import type { AppEnv } from '@/types/appEnv.ts'
import type { Services } from '@/types/services.ts'

import { handleError } from './handleError.ts'
import { mountRoutes } from './mountRoutes.ts'
import { requireCaller } from './requireCaller.ts'

type Options = {
	readonly services: Services
	/** The address of the web app. Browsers let no other site read our answers. */
	readonly webOrigin: string
}

export function createApp({ services, webOrigin }: Options): Hono<AppEnv> {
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
	// A browser first asks whether it may send a request.
	app.use(cors({ origin: webOrigin, credentials: true, exposeHeaders: ['X-Request-Id'] }))
	app.onError(handleError)
	app.notFound(c => {
		const { code, status } = commonError('NOT_FOUND')
		return c.json({ code }, status)
	})
	app.get('/health', c => c.json({ status: 'ok' }))
	// Every route after this one knows who calls. /health and the browser's question before a request need nobody.
	app.use(requireCaller)
	mountRoutes(app)
	return app
}
