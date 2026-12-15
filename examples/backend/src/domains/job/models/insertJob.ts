import type { Db } from '#src/db/db.ts'
import type { Job } from '../index.ts'
import { jobTable } from './jobTable.ts'

export async function insertJob(db: Db, job: Job): Promise<void> {
	await db.insert(jobTable).values({ payload: job })
}
