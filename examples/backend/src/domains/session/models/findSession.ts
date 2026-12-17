import { and, eq, gt, sql } from 'drizzle-orm'

import type { Db } from '@/db/db.ts'

import type { Session } from '../index.ts'

import { sessionTable } from './sessionTable.ts'

/** The session with this ID, unless it has expired. */
export async function findSession(db: Db, id: string): Promise<Session | null> {
	const [session] = await db
		.select()
		.from(sessionTable)
		.where(and(eq(sessionTable.id, id), gt(sessionTable.expiresAt, sql`now()`)))
	return session ?? null
}
