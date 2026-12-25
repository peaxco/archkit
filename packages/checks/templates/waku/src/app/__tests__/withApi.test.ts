import { Hono } from 'hono'
import { expect, it } from 'vitest'

import { runInScope } from '@/lib/request/index.ts'
import { createTestScope } from '@/testing/createTestScope.ts'

import { withApi } from '../withApi.ts'

it('answers /api itself, and leaves the rest to the pages', async () => {
	const app = new Hono().use(withApi()).get('*', c => c.text('page'))
	const { scope } = await createTestScope()
	const textOf = async (path: string) => (await runInScope(scope, async () => app.request(path))).text()
	expect(await textOf('/api/health')).toBe('{"status":"ok"}')
	expect(await textOf('/apis')).toBe('page')
})
