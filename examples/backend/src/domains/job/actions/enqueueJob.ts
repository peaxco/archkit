import type { Services } from '@/types/services.ts'

import { insertJob } from '../models/insertJob.ts'
import type { Job } from '../index.ts'

/** Call it inside the transaction that makes the job necessary. */
export async function enqueueJob({ db }: Services, job: Job): Promise<void> {
	await insertJob(db, job)
}
