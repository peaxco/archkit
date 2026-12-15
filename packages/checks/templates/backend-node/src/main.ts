import { serve } from '@hono/node-server'

import { createApp } from './app/createApp.ts'
import { connect } from './db/connect.ts'
import { env } from './env.ts'
import { createLogger } from './lib/logger/createLogger.ts'

const services = { db: connect(env.DATABASE_URL), log: createLogger(env.LOG_LEVEL) }

// Nobody is signed in until you connect your identity provider here.
const app = createApp({ services, authenticate: async () => null, webOrigin: env.WEB_ORIGIN })

serve({ fetch: app.fetch, port: env.PORT }, ({ port }) => services.log.info({ port }, 'listening'))
