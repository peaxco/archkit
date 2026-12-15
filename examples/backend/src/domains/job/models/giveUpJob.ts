import { eq } from 'drizzle-orm'

import type { Db } from '#src/db/db.ts'
import { jobTable } from './jobTable.ts'

/** The job stays in the table, because what it had to do hasn't happened. */
export async function giveUpJob(db: Db, id: string): Promise<void> {
	await db.update(jobTable).set({ status: 'givenUp' }).where(eq(jobTable.id, id))
}
