import { expect, it } from 'vitest'

import { runNextJob } from '@/domains/job/actions/index.ts'
import { listSessions, startSession } from '@/domains/session/actions/index.ts'
import { createTestServices } from '@/testing/createTestServices.ts'

import { userTable } from '../../models/userTable.ts'
import { disableUser } from '../disableUser.ts'
import { getUser } from '../getUser.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

const signedInUser = async () => {
	const services = await createTestServices()
	await services.db.insert(userTable).values({ id: ID, email: 'ada@example.com', status: 'active' })
	await startSession(services, ID)
	return services
}

it('signs the user out and asks for the email', async () => {
	const services = await signedInUser()
	const disabled = await disableUser(services, { id: ID, reason: 'abuse' })
	expect(await getUser(services, ID)).toEqual(disabled)
	expect(await listSessions(services, ID)).toEqual([])
	const emailed: string[] = []
	const sendUserDisabledEmail = async ({ userId }: { userId: string }) => void emailed.push(userId)
	await runNextJob(services, { sendUserDisabledEmail })
	expect(emailed).toEqual([ID])
})

it('changes nothing when a step fails', async () => {
	const services = await signedInUser()
	await services.db.execute('drop table job')
	await expect(disableUser(services, { id: ID, reason: 'abuse' })).rejects.toThrow()
	expect(await getUser(services, ID)).toMatchObject({ status: 'active' })
	expect(await listSessions(services, ID)).toHaveLength(1)
})

it('refuses to disable twice', async () => {
	const services = await signedInUser()
	await disableUser(services, { id: ID, reason: 'abuse' })
	const again = disableUser(services, { id: ID, reason: 'userRequest' })
	await expect(again).rejects.toMatchObject({ code: 'USER_ALREADY_DISABLED', status: 409 })
})

it('reports a user that does not exist', async () => {
	const attempt = disableUser(await createTestServices(), { id: ID, reason: 'abuse' })
	await expect(attempt).rejects.toMatchObject({ code: 'USER_NOT_FOUND' })
})
