import { createApp } from './app/createApp.ts'
import { createServices } from './app/createServices.ts'
import { env } from './env.ts'

export default {
	async fetch(request: Request, _bindings: unknown, context: ExecutionContext): Promise<Response> {
		const settings = env()
		const { services, close } = createServices(settings)
		const app = createApp({ services, webOrigin: settings.WEB_ORIGIN })
		try {
			return await app.fetch(request)
		} finally {
			// Closed after the answer is sent, so the request doesn't wait for it, and no connection is left open.
			context.waitUntil(close())
		}
	},
}
