import { Hono } from 'hono'
import { expect, it, vi } from 'vitest'
import type { ExecutionContext } from 'hono'

import { runInScope } from '@/lib/request/index.ts'
import { createTestScope } from '@/testing/createTestScope.ts'

import { withApi } from '../withApi.ts'

/** Stands in for a domain's route that answers first and works on after that. */
vi.mock('../mountRoutes.ts', () => ({
	mountRoutes: (api: Hono) => {
		api.get('/work', c => {
			c.executionCtx.waitUntil(Promise.resolve())
			return c.json(c.env)
		})
	},
}))

it('answers /api itself, and leaves the rest to the pages', async () => {
	const app = new Hono().use(withApi()).get('*', c => c.text('page'))
	const { scope } = await createTestScope()
	const textOf = async (path: string) => (await runInScope(scope, async () => app.request(path))).text()
	expect(await textOf('/api/health')).toBe('{"status":"ok"}')
	expect(await textOf('/apis')).toBe('page')
})

it('gives the routes the variables and the context of the Worker', async () => {
	const app = new Hono().use(withApi())
	const { scope } = await createTestScope()
	const waitUntil = vi.fn<ExecutionContext['waitUntil']>()
	const context = { waitUntil, passThroughOnException: () => undefined, props: undefined }
	const answer = await runInScope(scope, async () => app.request('/api/work', {}, { REGION: 'eu' }, context))
	expect(await answer.json()).toEqual({ REGION: 'eu' })
	expect(waitUntil).toHaveBeenCalledOnce()
})
