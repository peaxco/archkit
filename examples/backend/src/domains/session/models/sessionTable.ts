import { sql } from 'drizzle-orm'
import { index, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core'

// The foreign key to "user" is in a hand-written migration: importing userTable would open up the user domain.
export const sessionTable = pgTable(
	'session',
	{
		id: uuid().primaryKey().defaultRandom(),
		userId: uuid().notNull(),
		// A token that leaks stops working on its own. The database sets it, so every server agrees on the time.
		expiresAt: timestamp({ withTimezone: true }).notNull().default(sql`now() + interval '30 days'`),
	},
	table => [index().on(table.userId)],
)
