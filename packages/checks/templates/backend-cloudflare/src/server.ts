import { createApp } from './app/createApp.ts'
import { createServices } from './app/createServices.ts'
import { env } from './env.ts'

export default {
	fetch(request: Request): Response | Promise<Response> {
		const settings = env()
		// A Worker can't share a connection between requests.
		const services = createServices(settings)
		return createApp({ services, webOrigin: settings.WEB_ORIGIN }).fetch(request)
	},
}
