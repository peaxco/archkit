import { expect, it } from 'vitest'

import { createTestServices } from '@/testing/createTestServices.ts'

import { userTable } from '../../models/userTable.ts'
import { changeEmail } from '../changeEmail.ts'
import { disableUser } from '../disableUser.ts'
import { getUser } from '../getUser.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const CALLER = { kind: 'user', userId: ID } as const

it('works', async () => {
	const services = await createTestServices()
	await services.db.insert(userTable).values({ id: ID, email: 'old@example.com', status: 'active' })
	expect(await getUser(CALLER, services, ID)).toMatchObject({ status: 'active' })
	await changeEmail(CALLER, services, { id: ID, email: 'new@example.com' })
	expect(await getUser(CALLER, services, ID)).toMatchObject({
		email: 'new@example.com',
		status: 'pendingConfirmation',
	})
	await disableUser(CALLER, services, { id: ID, reason: 'abuse' })
	const late = changeEmail(CALLER, services, { id: ID, email: 'y@example.com' })
	await expect(late).rejects.toMatchObject({ code: 'UNABLE_TO_UPDATE_DISABLED_USER' })
})
