import { expect, it } from 'vitest'

import { createTestApp } from '@/testing/createTestApp.ts'
import { WEB_ORIGIN } from '@/testing/WEB_ORIGIN.ts'

it('answers an unknown path with a code', async () => {
	const { app } = await createTestApp()
	const response = await app.request('/nowhere')
	expect(response.status).toBe(404)
	expect(await response.json()).toEqual({ code: 'NOT_FOUND' })
})

it('reports health', async () => {
	const { app } = await createTestApp()
	expect((await app.request('/health')).status).toBe(200)
})

it.each([
	['lets the web app read answers and refusals', WEB_ORIGIN, WEB_ORIGIN],
	['lets no other site read them', 'https://somebody-else.example', null],
])('%s', async (_name, origin, allowed) => {
	const { app } = await createTestApp()
	const response = await app.request('/nowhere', { headers: { Origin: origin } })
	expect(response.status).toBe(404)
	expect(response.headers.get('Access-Control-Allow-Origin')).toBe(allowed)
})

it('answers a browser that asks whether it may send a change', async () => {
	const { app } = await createTestApp()
	const headers = { Origin: WEB_ORIGIN, 'Access-Control-Request-Method': 'PUT' }
	const response = await app.request('/nowhere', { method: 'OPTIONS', headers })
	expect(response.status).toBe(204)
	expect(response.headers.get('Access-Control-Allow-Methods')).toContain('PUT')
	expect(response.headers.get('Access-Control-Allow-Credentials')).toBe('true')
})
