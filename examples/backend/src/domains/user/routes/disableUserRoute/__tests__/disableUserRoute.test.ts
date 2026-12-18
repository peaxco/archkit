import { expect, it } from 'vitest'

import { createTestApp } from '@/testing/createTestApp.ts'
import { signIn } from '@/testing/signIn.ts'

import { userTable } from '../../../models/userTable.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

const disable = async (reason: string) => {
	const { app, services } = await createTestApp()
	await services.db.insert(userTable).values({ id: ID, email: 'ada@example.com', status: 'active' })
	const headers = await signIn(services, ID)
	return app.request(`/user/${ID}/disable`, { method: 'POST', headers, body: JSON.stringify({ reason }) })
}

it('answers with the disabled user', async () => {
	const response = await disable('userRequest')
	expect(response.status).toBe(200)
	expect(await response.json()).toMatchObject({ status: 'disabled', disabledReason: 'userRequest' })
})

it('rejects a reason it does not know', async () => {
	expect((await disable('boredom')).status).toBe(422)
})
