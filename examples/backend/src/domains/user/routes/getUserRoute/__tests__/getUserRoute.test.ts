import { expect, it } from 'vitest'

import { createTestApp } from '@/testing/createTestApp.ts'
import { signIn } from '@/testing/signIn.ts'

import { userTable } from '../../../models/userTable.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const OTHER = 'c41d9a3e-7b2f-4e8a-b5c6-1a9e3d7f2b04'

const withUsers = async () => {
	const { app, services } = await createTestApp()
	await services.db.insert(userTable).values([
		{ id: ID, email: 'ada@example.com' },
		{ id: OTHER, email: 'bob@example.com' },
	])
	return { app, services }
}

it('returns the account', async () => {
	const { app, services } = await withUsers()
	const response = await app.request(`/user/${ID}`, { headers: await signIn(services, ID) })
	expect(response.status).toBe(200)
	expect(await response.json()).toEqual({ status: 'pendingConfirmation', id: ID, email: 'ada@example.com' })
})

it("refuses somebody else's account", async () => {
	const { app, services } = await withUsers()
	const response = await app.request(`/user/${ID}`, { headers: await signIn(services, OTHER) })
	expect(response.status).toBe(403)
	expect(await response.json()).toEqual({ code: 'FORBIDDEN' })
})

it.each([
	['no session', {}],
	['a session that does not exist', { Authorization: `Bearer ${OTHER}` }],
])('answers 401 with %s', async (_, headers) => {
	const { app } = await withUsers()
	const response = await app.request(`/user/${ID}`, { headers })
	expect(response.status).toBe(401)
	expect(await response.json()).toEqual({ code: 'UNAUTHENTICATED' })
})
