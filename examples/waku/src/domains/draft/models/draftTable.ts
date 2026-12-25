import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

export const draftTable = pgTable('draft', {
	id: uuid().primaryKey().defaultRandom(),
	ownerId: uuid().notNull(),
	status: text({ enum: ['open', 'sent'] })
		.notNull()
		.default('open'),
	subject: text().notNull(),
	body: text().notNull(),
	sentAt: timestamp({ withTimezone: true }),
})
