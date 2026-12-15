import { commonError } from '#src/lib/errors/commonError.ts'
import type { Actor } from '#src/types/actor.ts'
import type { Services } from '#src/types/services.ts'
import type { Job } from '../index.ts'
import { insertJob } from '../models/insertJob.ts'

/** Call it inside the transaction that makes the job necessary. */
export async function enqueueJob(actor: Actor, { db }: Services, job: Job): Promise<void> {
	if (actor.kind === 'user') throw commonError('FORBIDDEN')
	await insertJob(db, job)
}
