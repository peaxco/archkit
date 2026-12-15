import { drizzle } from 'drizzle-orm/postgres-js'

import type { Db } from './db.ts'

export function connect(url: string): Db {
	return drizzle(url, { casing: 'snake_case' })
}
