import { bigint, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

export const jobTable = pgTable('job', {
	id: uuid().primaryKey().defaultRandom(),
	payload: jsonb().notNull(),
	createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
	/** To try a job again that was given up, set this to waiting and attempts to 0. */
	status: text({ enum: ['waiting', 'givenUp'] })
		.notNull()
		.default('waiting'),
	attempts: bigint({ mode: 'number' }).notNull().default(0),
	runAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})
