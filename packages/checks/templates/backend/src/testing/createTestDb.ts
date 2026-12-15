import { openAsBlob } from 'node:fs'

import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { inject } from 'vitest'

import type { Db } from '#src/db/db.ts'

/** A new, empty, migrated Postgres that lives in this process. Every call gives a separate one. */
export async function createTestDb(): Promise<Db> {
	const loadDataDir = await openAsBlob(inject('migratedDb'))
	return drizzle(new PGlite({ loadDataDir }), { casing: 'snake_case' })
}
