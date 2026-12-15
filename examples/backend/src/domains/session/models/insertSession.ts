import type { Db } from '#src/db/db.ts'
import type { Session } from '../index.ts'
import { sessionTable } from './sessionTable.ts'

export async function insertSession(db: Db, userId: string): Promise<Session> {
	const session: Session = { id: crypto.randomUUID(), userId }
	await db.insert(sessionTable).values(session)
	return session
}
