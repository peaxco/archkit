import { expect, it } from 'vitest'

import { createTestServices } from '@/testing/createTestServices.ts'

import { userTable } from '../../models/userTable.ts'
import { changeEmail } from '../changeEmail.ts'
import { getUser } from '../getUser.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const OTHER = 'c41d9a3e-7b2f-4e8a-b5c6-1a9e3d7f2b04'
const CALLER = { kind: 'user', userId: ID } as const
const INPUT = { id: ID, email: 'new@example.com' }

const withUser = async (row: Pick<typeof userTable.$inferInsert, 'status' | 'disabledReason'>) => {
	const services = await createTestServices()
	await services.db.insert(userTable).values({ id: ID, email: 'old@example.com', ...row })
	return services
}

it('asks an active user to confirm the new address', async () => {
	const services = await withUser({ status: 'active' })
	await changeEmail(CALLER, services, INPUT)
	expect(await getUser(CALLER, services, ID)).toEqual({ status: 'pendingConfirmation', ...INPUT })
})

it('leaves a disabled user alone', async () => {
	const services = await withUser({ status: 'disabled', disabledReason: 'abuse' })
	await expect(changeEmail(CALLER, services, INPUT)).rejects.toMatchObject({
		code: 'UNABLE_TO_UPDATE_DISABLED_USER',
		status: 409,
	})
	expect(await getUser(CALLER, services, ID)).toMatchObject({ email: 'old@example.com' })
})

it('reports a user that does not exist', async () => {
	const attempt = changeEmail(CALLER, await createTestServices(), INPUT)
	await expect(attempt).rejects.toMatchObject({ code: 'USER_NOT_FOUND', status: 404 })
})

it("refuses to change somebody else's address, before reading anything", async () => {
	const services = await withUser({ status: 'active' })
	const attempt = changeEmail({ kind: 'user', userId: OTHER }, services, INPUT)
	await expect(attempt).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })
	expect(await getUser(CALLER, services, ID)).toMatchObject({ email: 'old@example.com' })
})
