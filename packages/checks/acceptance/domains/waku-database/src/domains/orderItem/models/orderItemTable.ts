import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

export const orderItemTable = pgTable('order_item', {
	id: uuid().primaryKey().defaultRandom(),
	status: text({ enum: ['active', 'archived'] })
		.notNull()
		.default('active'),
	archivedAt: timestamp({ withTimezone: true }),
})
