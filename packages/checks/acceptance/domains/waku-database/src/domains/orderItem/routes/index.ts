import { Hono } from 'hono'

import type { AppEnv } from '@/types/appEnv.ts'

import { getOrderItemRoute } from './getOrderItemRoute/index.ts'

export const orderItemRoutes = new Hono<AppEnv>().route('/', getOrderItemRoute)
