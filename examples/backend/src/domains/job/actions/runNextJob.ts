import { commonError } from '#src/lib/errors/commonError.ts'
import type { Actor } from '#src/types/actor.ts'
import type { Services } from '#src/types/services.ts'
import { MAX_ATTEMPTS } from '../constants/MAX_ATTEMPTS.ts'
import type { JobHandlers } from '../index.ts'
import { claimJob } from '../models/claimJob.ts'
import { deleteJob } from '../models/deleteJob.ts'
import { giveUpJob } from '../models/giveUpJob.ts'
import { jobSchema } from '../schemas/jobSchema.ts'

type Outcome = 'idle' | 'finished' | 'failed' | 'givenUp'

/**
 * Tries one job. The handler runs outside any transaction, so a slow mail server holds no lock. The job is deleted only
 * after it worked, so it can run twice when the process dies in between: a handler must be safe to repeat, and done
 * within a minute.
 */
export async function runNextJob(actor: Actor, { db, log }: Services, handlers: JobHandlers): Promise<Outcome> {
	if (actor.kind !== 'system') throw commonError('FORBIDDEN')
	const claimed = await claimJob(db)
	if (claimed === null) return 'idle'
	const { id, attempts, payload } = claimed
	const giveUp = async (reason: object): Promise<Outcome> => {
		log.error({ jobId: id, ...reason }, 'job given up')
		await giveUpJob(db, id)
		return 'givenUp'
	}
	// The process died during the last try, so nobody has heard about it yet.
	if (attempts > MAX_ATTEMPTS) return giveUp({})
	try {
		const job = jobSchema.parse(payload)
		await handlers[job.kind](job)
	} catch (error) {
		if (attempts === MAX_ATTEMPTS) return giveUp({ err: error })
		log.warn({ jobId: id, attempts, err: error }, 'job failed')
		return 'failed'
	}
	await deleteJob(db, id)
	return 'finished'
}
