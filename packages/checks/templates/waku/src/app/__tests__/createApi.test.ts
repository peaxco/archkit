import { expect, it } from 'vitest'

import { createTestApi } from '@/testing/createTestApi.ts'

it('reports health', async () => {
	const { request } = await createTestApi()
	expect((await request('/api/health')).status).toBe(200)
})

it('answers an unknown path with a code', async () => {
	const { request } = await createTestApi()
	const response = await request('/api/nowhere')
	expect(response.status).toBe(404)
	expect(await response.json()).toEqual({ code: 'NOT_FOUND' })
})

it.each([
	['http://localhost', 404],
	['https://somebody-else.example', 403],
])('takes a form from %s with %i', async (origin, status) => {
	const { request } = await createTestApi()
	const headers = { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' }
	expect((await request('/api/nowhere', { method: 'POST', body: 'a=1', headers })).status).toBe(status)
})
