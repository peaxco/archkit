import { Hono } from 'hono'

import type { AppEnv } from '#src/types/appEnv.ts'
import { changeEmailRoute } from './changeEmail/index.ts'
import { disableUserRoute } from './disableUser/index.ts'
import { getUserRoute } from './getUser/index.ts'

export const userRoutes = new Hono<AppEnv>()
	.route('/', getUserRoute)
	.route('/', changeEmailRoute)
	.route('/', disableUserRoute)
