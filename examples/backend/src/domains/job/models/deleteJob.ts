import { eq } from 'drizzle-orm'

import type { Db } from '#src/db/db.ts'
import { jobTable } from './jobTable.ts'

export async function deleteJob(db: Db, id: string): Promise<void> {
	await db.delete(jobTable).where(eq(jobTable.id, id))
}
