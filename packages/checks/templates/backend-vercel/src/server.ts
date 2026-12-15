import { Hono } from 'hono'

import { createApp } from './app/createApp.ts'
import { createServices } from './app/createServices.ts'
import { env } from './env.ts'
import { commonError } from './lib/errors/commonError.ts'
import { createLogger } from './lib/logger/createLogger.ts'
import type { AppEnv } from './types/appEnv.ts'

/** Made on the first request. Fluid compute sends many requests to one instance, so they share it. */
let app: Hono<AppEnv> | null = null

function start(): Hono<AppEnv> {
	const settings = env()
	const services = createServices(settings)
	return createApp({ services, webOrigin: settings.WEB_ORIGIN })
}

const server = new Hono().all('*', c => {
	app ??= start()
	return app.fetch(c.req.raw)
})

// The app answers its own errors, so this only sees start() fail, for example on a wrong variable.
server.onError((error, c) => {
	const { code, status } = commonError('INTERNAL_ERROR')
	createLogger('error').error({ code, err: error }, 'could not start')
	return c.json({ code }, status)
})

/** yarn build bundles this into dist/server.js, and Vercel serves its default export. */
export default server
