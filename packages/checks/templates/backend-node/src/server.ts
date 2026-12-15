import { serve } from '@hono/node-server'

import { createApp } from './app/createApp.ts'
import { createServices } from './app/createServices.ts'
import { env } from './env.ts'

const services = createServices(env)

const app = createApp({ services, webOrigin: env.WEB_ORIGIN })

serve({ fetch: app.fetch, port: env.PORT }, ({ port }) => services.log.info({ port }, 'listening'))
