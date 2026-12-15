import { attachDatabasePool } from '@vercel/functions'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

import type { Db } from './db.ts'

/**
 * One pool for the instance, which Fluid compute shares between requests. attachDatabasePool keeps the instance alive
 * until idle connections close, so a suspended instance holds none. It needs idle_timeout, in seconds.
 */
export function connect(url: string): Db {
	const client = postgres(url, { idle_timeout: 5 })
	attachDatabasePool(client)
	return drizzle(client, { casing: 'snake_case' })
}
