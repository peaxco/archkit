import type { Hono } from 'hono'

import type { AppEnv } from '@/types/appEnv.ts'

export function mountRoutes(_app: Hono<AppEnv>): void {
	// Each domain's routes, such as: app.route('/user', userRoutes)
}
