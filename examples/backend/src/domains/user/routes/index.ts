import { Hono } from 'hono'

import type { AppEnv } from '@/types/appEnv.ts'

import { changeEmailRoute } from './changeEmailRoute/index.ts'
import { disableUserRoute } from './disableUserRoute/index.ts'
import { getUserRoute } from './getUserRoute/index.ts'

export const userRoutes = new Hono<AppEnv>()
	.route('/', getUserRoute)
	.route('/', changeEmailRoute)
	.route('/', disableUserRoute)
