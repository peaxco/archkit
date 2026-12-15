import type { Hono } from 'hono'

import type { AppEnv } from '#src/types/appEnv.ts'

export function mountRoutes(_app: Hono<AppEnv>): void {
	// archkit new-domain adds routes above this line
}
