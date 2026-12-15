import { expect, it } from 'vitest'

import { BACKEND, createProject } from '../../../testing/createProject.ts'
import { unsafeMigrations } from '../squawk.ts'

const MIGRATION = { 'drizzle/0001_a.sql': 'alter table a add column b text not null;' }

it('skips a backend without a database, even with SQL files in drizzle/', () => {
	expect(unsafeMigrations(createProject({ ...BACKEND, database: false }, MIGRATION))).toMatchObject({
		status: 'skipped',
		reason: 'No database',
	})
})

it('looks for new migrations in a backend with a database', () => {
	expect(unsafeMigrations(createProject({ ...BACKEND, database: true }, {}))).toMatchObject({
		status: 'skipped',
		reason: 'No new migrations',
	})
})
