import { createApp } from './app/createApp.ts'
import { connect } from './db/connect.ts'
import { getEnv } from './env.ts'
import { createLogger } from './lib/logger/createLogger.ts'

export default {
	fetch(request: Request): Response | Promise<Response> {
		const env = getEnv()
		// A Worker can't share a connection between requests.
		const services = { db: connect(env.DATABASE_URL), log: createLogger(env.LOG_LEVEL) }
		// Nobody is signed in until you connect your identity provider here.
		return createApp({ services, authenticate: async () => null, webOrigin: env.WEB_ORIGIN }).fetch(request)
	},
}
