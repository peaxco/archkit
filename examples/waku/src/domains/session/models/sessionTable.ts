import { sql } from 'drizzle-orm'
import { pgTable, timestamp, uuid } from 'drizzle-orm/pg-core'

export const sessionTable = pgTable('session', {
	id: uuid().primaryKey().defaultRandom(),
	userId: uuid().notNull(),
	// A cookie that leaks stops working on its own. The database sets it, so every server agrees on the time.
	expiresAt: timestamp({ withTimezone: true }).notNull().default(sql`now() + interval '30 days'`),
})
