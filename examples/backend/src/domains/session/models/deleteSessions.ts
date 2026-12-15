import { eq } from 'drizzle-orm'

import type { Db } from '#src/db/db.ts'
import { sessionTable } from './sessionTable.ts'

export async function deleteSessions(db: Db, userId: string): Promise<void> {
	await db.delete(sessionTable).where(eq(sessionTable.userId, userId))
}
