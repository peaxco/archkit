import { and, asc, eq, lte, sql } from 'drizzle-orm'

import type { Db } from '#src/db/db.ts'
import { jobTable } from './jobTable.ts'

type Claimed = { readonly id: string; readonly attempts: number; readonly payload: unknown }

/**
 * Counts the try and hides the job for a while, all in one statement: 1 minute after the first try, then 2, 4 and so on.
 * A job that fails, or whose worker dies, comes back by itself and never holds up the others.
 */
export async function claimJob(db: Db): Promise<Claimed | null> {
	const next = db
		.select({ id: jobTable.id })
		.from(jobTable)
		.where(and(eq(jobTable.status, 'waiting'), lte(jobTable.runAt, sql`now()`)))
		.orderBy(asc(jobTable.runAt))
		.limit(1)
		.for('update', { skipLocked: true })
	const [claimed] = await db
		.update(jobTable)
		.set({
			attempts: sql`${jobTable.attempts} + 1`,
			runAt: sql`now() + interval '1 minute' * power(2, ${jobTable.attempts})`,
		})
		.where(eq(jobTable.id, next))
		.returning({ id: jobTable.id, attempts: jobTable.attempts, payload: jobTable.payload })
	return claimed ?? null
}
