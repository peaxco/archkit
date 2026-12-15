import { eq } from 'drizzle-orm'

import type { Db } from '#src/db/db.ts'
import type { User } from '../index.ts'
import { userTable } from './userTable.ts'

/** Takes a whole User, so a row can't end up with fields that don't belong to its status. */
export async function saveUser(db: Db, user: User): Promise<void> {
	const disabledReason = user.status === 'disabled' ? user.disabledReason : null
	await db
		.update(userTable)
		.set({ email: user.email, status: user.status, disabledReason })
		.where(eq(userTable.id, user.id))
}
