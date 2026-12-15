import { expect, it } from 'vitest'

import { createTestServices } from '#src/testing/createTestServices.ts'
import type { Actor } from '#src/types/actor.ts'
import { userTable } from '../../models/userTable.ts'
import { changeEmail } from '../changeEmail.ts'
import { disableUser } from '../disableUser.ts'
import { getUser } from '../getUser.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const OWNER: Actor = { kind: 'user', userId: ID }
const ADMIN: Actor = { kind: 'admin', userId: 'admin-1' }

it('works', async () => {
	const services = await createTestServices()
	await services.db.insert(userTable).values({ id: ID, email: 'old@example.com', status: 'active' })
	expect(await getUser(OWNER, services, ID)).toMatchObject({ status: 'active' })
	await changeEmail(OWNER, services, { id: ID, email: 'new@example.com' })
	expect(await getUser(OWNER, services, ID)).toMatchObject({
		email: 'new@example.com',
		status: 'pendingConfirmation',
	})
	const stranger = changeEmail({ kind: 'user', userId: 'else' }, services, { id: ID, email: 'x@example.com' })
	await expect(stranger).rejects.toMatchObject({ code: 'FORBIDDEN' })
	await disableUser(ADMIN, services, { id: ID, reason: 'abuse' })
	const late = changeEmail(OWNER, services, { id: ID, email: 'y@example.com' })
	await expect(late).rejects.toMatchObject({ code: 'UNABLE_TO_UPDATE_DISABLED_USER' })
})
