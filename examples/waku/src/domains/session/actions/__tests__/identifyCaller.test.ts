import { expect, it } from 'vitest'

import { createTestServices } from '@/testing/createTestServices.ts'

import { identifyCaller } from '../identifyCaller.ts'
import { startSession } from '../startSession.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

it('knows the user of a session, until it expires', async () => {
	const services = await createTestServices()
	const session = await startSession(services, ID)
	expect(await identifyCaller(services, session.id)).toEqual({ kind: 'user', userId: ID })
	await services.db.execute(`update session set expires_at = now() - interval '1 second' where id = '${session.id}'`)
	expect(await identifyCaller(services, session.id)).toBeNull()
})

it.each([
	['a session that does not exist', ID],
	['something that is no session ID', "' or 1=1 --"],
])('knows nobody for %s', async (_, sessionId) => {
	expect(await identifyCaller(await createTestServices(), sessionId)).toBeNull()
})
