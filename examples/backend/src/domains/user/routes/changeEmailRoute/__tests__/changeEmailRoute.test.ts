import { expect, it } from 'vitest'

import { createTestApp } from '@/testing/createTestApp.ts'
import { signIn } from '@/testing/signIn.ts'

import { userTable } from '../../../models/userTable.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

const put = async (email: string) => {
	const { app, services } = await createTestApp()
	await services.db.insert(userTable).values({ id: ID, email: 'old@example.com', status: 'active' })
	const headers = await signIn(services, ID)
	return app.request(`/user/${ID}/email`, { method: 'PUT', headers, body: JSON.stringify({ email }) })
}

it('answers with the changed user', async () => {
	const response = await put('new@example.com')
	expect(response.status).toBe(200)
	expect(await response.json()).toEqual({ status: 'pendingConfirmation', id: ID, email: 'new@example.com' })
})

it('rejects something that is not an address', async () => {
	const response = await put('nope')
	expect(response.status).toBe(422)
	expect(await response.json()).toMatchObject({ code: 'VALIDATION_FAILED', issues: [{ path: 'email' }] })
})
