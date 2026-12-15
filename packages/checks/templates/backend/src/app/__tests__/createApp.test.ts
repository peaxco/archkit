import { expect, it } from 'vitest'

import { createTestApp, WEB_ORIGIN } from '#src/testing/createTestApp.ts'

it('answers an unknown path with a code', async () => {
	const { app } = await createTestApp({ kind: 'admin', userId: 'admin-1' })
	const response = await app.request('/nowhere')
	expect(response.status).toBe(404)
	expect(await response.json()).toEqual({ code: 'NOT_FOUND' })
})

it('turns away a caller who is not signed in', async () => {
	const { app } = await createTestApp(null)
	const response = await app.request('/nowhere')
	expect(response.status).toBe(401)
	expect(await response.json()).toEqual({ code: 'UNAUTHENTICATED' })
})

it('reports health without signing in', async () => {
	const { app } = await createTestApp(null)
	expect((await app.request('/health')).status).toBe(200)
})

it.each([
	['lets the web app read answers and refusals', WEB_ORIGIN, WEB_ORIGIN],
	['lets no other site read them', 'https://somebody-else.example', null],
])('%s', async (_name, origin, allowed) => {
	const { app } = await createTestApp(null)
	const response = await app.request('/nowhere', { headers: { Origin: origin } })
	expect(response.status).toBe(401)
	expect(response.headers.get('Access-Control-Allow-Origin')).toBe(allowed)
})

it('answers a browser that asks whether it may send a change', async () => {
	const { app } = await createTestApp(null)
	const headers = { Origin: WEB_ORIGIN, 'Access-Control-Request-Method': 'PUT' }
	const response = await app.request('/nowhere', { method: 'OPTIONS', headers })
	expect(response.status).toBe(204)
	expect(response.headers.get('Access-Control-Allow-Methods')).toContain('PUT')
	expect(response.headers.get('Access-Control-Allow-Credentials')).toBe('true')
})
