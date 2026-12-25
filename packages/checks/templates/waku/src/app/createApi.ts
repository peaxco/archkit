import { Hono } from 'hono'
import { csrf } from 'hono/csrf'
import type { BlankSchema } from 'hono/types'

import { commonError } from '@/lib/errors/index.ts'
import { requestScope } from '@/lib/request/index.ts'
import type { AppEnv } from '@/types/appEnv.ts'

import { handleError } from './handleError.ts'
import { mountRoutes } from './mountRoutes.ts'

/** The app's own addresses under /api, for programs and downloads. Its pages load data themselves and call server functions. */
export function createApi(): Hono<AppEnv, BlankSchema, '/api'> {
	const api = new Hono<AppEnv>().basePath('/api')
	api.use(async (c, next) => {
		c.set('services', requestScope().services)
		await next()
	})
	// A form on another site could otherwise send a request with the visitor's cookies.
	api.use(csrf())
	api.onError(handleError)
	api.notFound(c => {
		const { code, status } = commonError('NOT_FOUND')
		return c.json({ code }, status)
	})
	api.get('/health', c => c.json({ status: 'ok' }))
	mountRoutes(api)
	return api
}
