import type { Db } from '@/db/db.ts'

import type { Session } from '../index.ts'

import { sessionTable } from './sessionTable.ts'

export async function insertSession(db: Db, userId: string): Promise<Session> {
	const [session] = await db.insert(sessionTable).values({ userId }).returning()
	if (session === undefined) {
		throw new Error('The insert returned no session')
	}
	return session
}
