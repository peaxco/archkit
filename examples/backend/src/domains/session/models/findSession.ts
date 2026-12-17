import { eq } from 'drizzle-orm'

import type { Db } from '@/db/db.ts'

import type { Session } from '../index.ts'

import { sessionTable } from './sessionTable.ts'

export async function findSession(db: Db, id: string): Promise<Session | null> {
	const [session] = await db.select().from(sessionTable).where(eq(sessionTable.id, id))
	return session ?? null
}
