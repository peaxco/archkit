import type { Hono } from 'hono'
import type { BlankSchema } from 'hono/types'

import type { AppEnv } from '@/types/appEnv.ts'

export function mountRoutes(_api: Hono<AppEnv, BlankSchema, '/api'>): void {
	// Each domain's routes, such as: api.route('/user', userRoutes)
}
