import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

export const __domain__Table = pgTable('__domain_snake__', {
	id: uuid().primaryKey().defaultRandom(),
	status: text({ enum: ['active', 'archived'] })
		.notNull()
		.default('active'),
	archivedAt: timestamp({ withTimezone: true }),
})
