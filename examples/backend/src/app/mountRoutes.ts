import type { Hono } from 'hono'

import { userRoutes } from '#src/domains/user/routes/index.ts'
import type { AppEnv } from '#src/types/appEnv.ts'

export function mountRoutes(app: Hono<AppEnv>): void {
	app.route('/user', userRoutes)
	// archkit new-domain adds routes above this line
}
