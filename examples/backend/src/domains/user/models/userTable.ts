import { pgTable, text, uuid } from 'drizzle-orm/pg-core'

export const userTable = pgTable('user', {
	id: uuid().primaryKey().defaultRandom(),
	email: text().notNull(),
	status: text({ enum: ['pendingConfirmation', 'active', 'disabled'] })
		.notNull()
		.default('pendingConfirmation'),
	disabledReason: text({ enum: ['abuse', 'userRequest'] }),
})
