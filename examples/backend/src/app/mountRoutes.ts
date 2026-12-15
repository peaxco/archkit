import type { Hono } from 'hono'

import { userRoutes } from '@/domains/user/routes/index.ts'
import type { AppEnv } from '@/types/appEnv.ts'

export function mountRoutes(app: Hono<AppEnv>): void {
	app.route('/user', userRoutes)
}
