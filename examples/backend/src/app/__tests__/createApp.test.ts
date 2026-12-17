import { expect, it } from 'vitest'

import { createTestApp } from '@/testing/createTestApp.ts'
import { signIn } from '@/testing/signIn.ts'
import { WEB_ORIGIN } from '@/testing/WEB_ORIGIN.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

it('answers a request without a caller with a code, also on a path that does not exist', async () => {
	const { app } = await createTestApp()
	const response = await app.request('/nowhere')
	expect(response.status).toBe(401)
	expect(await response.json()).toEqual({ code: 'UNAUTHENTICATED' })
})

it('answers an unknown path with a code', async () => {
	const { app, services } = await createTestApp()
	// The app may not import a domain's table, so the user is written as SQL.
	await services.db.execute(`insert into "user" (id, email) values ('${ID}', 'ada@example.com')`)
	const response = await app.request('/nowhere', { headers: await signIn(services, ID) })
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
	expect(response.status).toBe(401)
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
