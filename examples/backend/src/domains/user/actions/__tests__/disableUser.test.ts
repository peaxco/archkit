import { expect, it } from 'vitest'

import { runNextJob } from '@/domains/job/actions/index.ts'
import { identifyCaller, startSession } from '@/domains/session/actions/index.ts'
import { createTestServices } from '@/testing/createTestServices.ts'

import { userTable } from '../../models/userTable.ts'
import { disableUser } from '../disableUser.ts'
import { getUser } from '../getUser.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const OTHER = 'c41d9a3e-7b2f-4e8a-b5c6-1a9e3d7f2b04'
const CALLER = { kind: 'user', userId: ID } as const

const signedInUser = async () => {
	const services = await createTestServices()
	await services.db.insert(userTable).values({ id: ID, email: 'ada@example.com', status: 'active' })
	const session = await startSession(services, ID)
	return { services, token: session.id }
}

it('signs the user out, nobody else, and asks for the email', async () => {
	const { services, token } = await signedInUser()
	await services.db.insert(userTable).values({ id: OTHER, email: 'bob@example.com', status: 'active' })
	const other = await startSession(services, OTHER)
	const disabled = await disableUser(CALLER, services, { id: ID, reason: 'abuse' })
	expect(await getUser(CALLER, services, ID)).toEqual(disabled)
	expect(await identifyCaller(services, token)).toBeNull()
	expect(await identifyCaller(services, other.id)).toEqual({ kind: 'user', userId: OTHER })
	const emailed: string[] = []
	const sendUserDisabledEmail = async ({ userId }: { userId: string }) => void emailed.push(userId)
	await runNextJob(services, { sendUserDisabledEmail })
	expect(emailed).toEqual([ID])
})

it('changes nothing when a step fails', async () => {
	const { services, token } = await signedInUser()
	await services.db.execute('drop table job')
	await expect(disableUser(CALLER, services, { id: ID, reason: 'abuse' })).rejects.toThrow()
	expect(await getUser(CALLER, services, ID)).toMatchObject({ status: 'active' })
	expect(await identifyCaller(services, token)).toEqual(CALLER)
})

it('refuses to disable twice', async () => {
	const { services } = await signedInUser()
	await disableUser(CALLER, services, { id: ID, reason: 'abuse' })
	const again = disableUser(CALLER, services, { id: ID, reason: 'userRequest' })
	await expect(again).rejects.toMatchObject({ code: 'USER_ALREADY_DISABLED', status: 409 })
})

it('reports a user that does not exist', async () => {
	const attempt = disableUser(CALLER, await createTestServices(), { id: ID, reason: 'abuse' })
	await expect(attempt).rejects.toMatchObject({ code: 'USER_NOT_FOUND' })
})

it('refuses to disable somebody else, and leaves them signed in', async () => {
	const { services, token } = await signedInUser()
	const attempt = disableUser({ kind: 'user', userId: OTHER }, services, { id: ID, reason: 'abuse' })
	await expect(attempt).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })
	expect(await identifyCaller(services, token)).toEqual(CALLER)
})
