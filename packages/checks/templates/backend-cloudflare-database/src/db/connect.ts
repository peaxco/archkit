import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

import type { Db } from './db.ts'

type Connection = { readonly db: Db; readonly close: () => Promise<void> }

/**
 * A connection for one request, and how to close it: a Worker can't share one between requests. A Worker holds at most
 * six connections at once, so the client opens at most five. fetch_types: false saves a query on every request; turn it
 * back on if a column is an array of an enum or another custom type.
 */
export function connect(url: string): Connection {
	const client = postgres(url, { max: 5, fetch_types: false })
	return { db: drizzle(client, { casing: 'snake_case' }), close: () => client.end() }
}
