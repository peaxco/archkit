import { expect, it } from 'vitest'

import { createTestApp } from '#src/testing/createTestApp.ts'
import { __domain__Table } from '../../../models/__domain__Table.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const ADMIN = { kind: 'admin', userId: 'admin-1' } as const

it('returns what an admin asks for', async () => {
	const { app, services } = await createTestApp(ADMIN)
	await services.db.insert(__domain__Table).values({ id: ID })
	const response = await app.request(`/__domain__/${ID}`)
	expect(response.status).toBe(200)
	expect(await response.json()).toEqual({ status: 'active', id: ID })
})

it('answers 404 with a code when there is none', async () => {
	const { app } = await createTestApp(ADMIN)
	const response = await app.request(`/__domain__/${ID}`)
	expect(response.status).toBe(404)
	expect(await response.json()).toEqual({ code: '__DOMAIN___NOT_FOUND' })
})

it('refuses a user who may not read it', async () => {
	const { app } = await createTestApp({ kind: 'user', userId: 'user-1' })
	const response = await app.request(`/__domain__/${ID}`)
	expect(response.status).toBe(403)
	expect(await response.json()).toEqual({ code: 'FORBIDDEN' })
})

it('rejects an id that is not a UUID', async () => {
	const { app } = await createTestApp(ADMIN)
	const response = await app.request('/__domain__/42')
	expect(response.status).toBe(422)
	expect(await response.json()).toMatchObject({ code: 'VALIDATION_FAILED', issues: [{ path: 'id' }] })
})
