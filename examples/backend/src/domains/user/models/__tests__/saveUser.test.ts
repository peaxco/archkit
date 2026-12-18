import { expect, it } from 'vitest'

import { createTestServices } from '@/testing/createTestServices.ts'

import { saveUser } from '../saveUser.ts'
import { userTable } from '../userTable.ts'

const ADA = { id: 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11', email: 'ada@example.com' }

it('forgets why a user was disabled once they are active again', async () => {
	const { db } = await createTestServices()
	await db.insert(userTable).values({ ...ADA, status: 'disabled', disabledReason: 'abuse' })
	await saveUser(db, { ...ADA, status: 'active' })
	expect(await db.select().from(userTable)).toEqual([
		expect.objectContaining({ status: 'active', disabledReason: null }),
	])
})
