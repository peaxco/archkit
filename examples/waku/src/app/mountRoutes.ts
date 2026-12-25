import type { Hono } from 'hono'
import type { BlankSchema } from 'hono/types'

import { draftRoutes } from '@/domains/draft/routes/index.ts'
import type { AppEnv } from '@/types/appEnv.ts'

export function mountRoutes(api: Hono<AppEnv, BlankSchema, '/api'>): void {
	api.route('/draft', draftRoutes)
}
