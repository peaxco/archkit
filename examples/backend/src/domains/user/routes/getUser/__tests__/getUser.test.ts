import { expect, it } from 'vitest'

import { createTestApp } from '#src/testing/createTestApp.ts'
import { userTable } from '../../../models/userTable.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

it('shows people their own account', async () => {
	const { app, services } = await createTestApp({ kind: 'user', userId: ID })
	await services.db.insert(userTable).values({ id: ID, email: 'ada@example.com' })
	const response = await app.request(`/user/${ID}`)
	expect(response.status).toBe(200)
	expect(await response.json()).toEqual({ status: 'pendingConfirmation', id: ID, email: 'ada@example.com' })
})

it("hides other people's accounts", async () => {
	const { app } = await createTestApp({ kind: 'user', userId: 'somebody-else' })
	const response = await app.request(`/user/${ID}`)
	expect(response.status).toBe(403)
	expect(await response.json()).toEqual({ code: 'FORBIDDEN' })
})

it('answers 404 when there is nobody with that id', async () => {
	const { app } = await createTestApp({ kind: 'admin', userId: 'admin-1' })
	const response = await app.request(`/user/${ID}`)
	expect(response.status).toBe(404)
	expect(await response.json()).toEqual({ code: 'USER_NOT_FOUND' })
})
