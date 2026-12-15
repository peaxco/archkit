import { eq } from 'drizzle-orm'

import type { Db } from '#src/db/db.ts'
import type { Session } from '../index.ts'
import { sessionTable } from './sessionTable.ts'

export async function findSessions(db: Db, userId: string): Promise<Session[]> {
	return db.select().from(sessionTable).where(eq(sessionTable.userId, userId))
}
