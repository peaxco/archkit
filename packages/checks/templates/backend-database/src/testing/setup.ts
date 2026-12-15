import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import type { TestProject } from 'vitest/node'

const MIGRATIONS = './drizzle'

declare module 'vitest' {
	interface ProvidedContext {
		migratedDb: string
	}
}

/** Vitest's global setup, run once before all tests. Starting Postgres takes seconds, copying a migrated one takes milliseconds. */
export async function setup(project: TestProject): Promise<() => void> {
	const client = new PGlite()
	if (existsSync(`${MIGRATIONS}/meta/_journal.json`)) {
		await migrate(drizzle(client, { casing: 'snake_case' }), { migrationsFolder: MIGRATIONS })
	}
	const folder = mkdtempSync(path.join(tmpdir(), 'test-db-'))
	const file = path.join(folder, 'migrated.tar')
	const dump = await client.dumpDataDir('none')
	writeFileSync(file, new Uint8Array(await dump.arrayBuffer()))
	await client.close()
	project.provide('migratedDb', file)
	return () => rmSync(folder, { recursive: true })
}
