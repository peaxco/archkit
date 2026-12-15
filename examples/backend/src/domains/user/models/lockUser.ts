import { eq } from 'drizzle-orm'

import type { Db } from '#src/db/db.ts'
import type { User } from '../index.ts'
import { userSchema } from '../schemas/userSchema.ts'
import { userTable } from './userTable.ts'

/** Reads a user that is about to change. Others wait until the transaction ends, so no update is lost. */
export async function lockUser(tx: Db, id: string): Promise<User | null> {
	const [row] = await tx.select().from(userTable).where(eq(userTable.id, id)).for('update')
	return row === undefined ? null : userSchema.parse(row)
}
