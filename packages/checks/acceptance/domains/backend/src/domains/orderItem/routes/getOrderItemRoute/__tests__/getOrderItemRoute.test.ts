import { expect, it } from 'vitest'

import { createTestApp } from '@/testing/createTestApp.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
it('returns the one asked for', async () => {
	const { app } = await createTestApp()
	const response = await app.request(`/orderItem/${ID}`)
	expect(response.status).toBe(200)
	expect(await response.json()).toEqual({ status: 'active', id: ID })
})

it('rejects an id that is not a UUID', async () => {
	const { app } = await createTestApp()
	const response = await app.request('/orderItem/42')
	expect(response.status).toBe(422)
	expect(await response.json()).toMatchObject({ code: 'VALIDATION_FAILED', issues: [{ path: 'id' }] })
})
