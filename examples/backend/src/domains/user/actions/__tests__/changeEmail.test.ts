import { expect, it } from 'vitest'

import { createTestServices } from '#src/testing/createTestServices.ts'
import type { Actor } from '#src/types/actor.ts'
import { userTable } from '../../models/userTable.ts'
import { changeEmail } from '../changeEmail.ts'
import { getUser } from '../getUser.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const OWNER: Actor = { kind: 'user', userId: ID }
const INPUT = { id: ID, email: 'new@example.com' }

const withUser = async (row: Pick<typeof userTable.$inferInsert, 'status' | 'disabledReason'>) => {
	const services = await createTestServices()
	await services.db.insert(userTable).values({ id: ID, email: 'old@example.com', ...row })
	return services
}

it('asks an active user to confirm the new address', async () => {
	const services = await withUser({ status: 'active' })
	await changeEmail(OWNER, services, INPUT)
	expect(await getUser(OWNER, services, ID)).toEqual({ status: 'pendingConfirmation', ...INPUT })
})

it('leaves a disabled user alone', async () => {
	const services = await withUser({ status: 'disabled', disabledReason: 'abuse' })
	await expect(changeEmail(OWNER, services, INPUT)).rejects.toMatchObject({
		code: 'UNABLE_TO_UPDATE_DISABLED_USER',
		status: 409,
	})
	expect(await getUser(OWNER, services, ID)).toMatchObject({ email: 'old@example.com' })
})

it('refuses somebody else', async () => {
	const services = await withUser({ status: 'active' })
	const attempt = changeEmail({ kind: 'user', userId: 'somebody-else' }, services, INPUT)
	await expect(attempt).rejects.toMatchObject({ code: 'FORBIDDEN' })
})

it('reports a user that does not exist', async () => {
	const attempt = changeEmail(OWNER, await createTestServices(), INPUT)
	await expect(attempt).rejects.toMatchObject({ code: 'USER_NOT_FOUND', status: 404 })
})
