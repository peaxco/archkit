import { Hono } from 'hono'

import type { AppEnv } from '@/types/appEnv.ts'

import { exportDraftRoute } from './exportDraftRoute/index.ts'

export const draftRoutes = new Hono<AppEnv>().route('/', exportDraftRoute)
