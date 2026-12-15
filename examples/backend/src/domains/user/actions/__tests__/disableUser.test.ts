import { expect, it } from 'vitest'

import { runNextJob } from '#src/domains/job/actions/index.ts'
import { listSessions, startSession } from '#src/domains/session/actions/index.ts'
import { createTestServices } from '#src/testing/createTestServices.ts'
import type { Actor } from '#src/types/actor.ts'
import { userTable } from '../../models/userTable.ts'
import { disableUser } from '../disableUser.ts'
import { getUser } from '../getUser.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const ADMIN: Actor = { kind: 'admin', userId: 'admin-1' }
const JOB: Actor = { kind: 'system', job: 'test' }

const signedInUser = async () => {
	const services = await createTestServices()
	await services.db.insert(userTable).values({ id: ID, email: 'ada@example.com', status: 'active' })
	await startSession(JOB, services, ID)
	return services
}

it('signs the user out and asks for the email', async () => {
	const services = await signedInUser()
	const disabled = await disableUser(ADMIN, services, { id: ID, reason: 'abuse' })
	expect(await getUser(ADMIN, services, ID)).toEqual(disabled)
	expect(await listSessions(ADMIN, services, ID)).toEqual([])
	const emailed: string[] = []
	const sendUserDisabledEmail = async ({ userId }: { userId: string }) => void emailed.push(userId)
	await runNextJob(JOB, services, { sendUserDisabledEmail })
	expect(emailed).toEqual([ID])
})

it('changes nothing when a step fails', async () => {
	const services = await signedInUser()
	await services.db.execute('drop table job')
	await expect(disableUser(ADMIN, services, { id: ID, reason: 'abuse' })).rejects.toThrow()
	expect(await getUser(ADMIN, services, ID)).toMatchObject({ status: 'active' })
	expect(await listSessions(ADMIN, services, ID)).toHaveLength(1)
})

it('refuses a user, even for their own account', async () => {
	const services = await signedInUser()
	const attempt = disableUser({ kind: 'user', userId: ID }, services, { id: ID, reason: 'userRequest' })
	await expect(attempt).rejects.toMatchObject({ code: 'FORBIDDEN' })
})

it('refuses to disable twice', async () => {
	const services = await signedInUser()
	await disableUser(ADMIN, services, { id: ID, reason: 'abuse' })
	const again = disableUser(ADMIN, services, { id: ID, reason: 'userRequest' })
	await expect(again).rejects.toMatchObject({ code: 'USER_ALREADY_DISABLED', status: 409 })
})

it('reports a user that does not exist', async () => {
	const attempt = disableUser(ADMIN, await createTestServices(), { id: ID, reason: 'abuse' })
	await expect(attempt).rejects.toMatchObject({ code: 'USER_NOT_FOUND' })
})
