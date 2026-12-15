import { index, pgTable, uuid } from 'drizzle-orm/pg-core'

// The foreign key to "user" is in a hand-written migration: importing userTable would open up the user domain.
export const sessionTable = pgTable(
	'session',
	{ id: uuid().primaryKey().defaultRandom(), userId: uuid().notNull() },
	table => [index().on(table.userId)],
)
