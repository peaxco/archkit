import { expect, it } from 'vitest'

import { BACKEND, createProject, WAKU } from '../../../testing/createProject.ts'
import { unsafeMigrations } from '../squawk.ts'

const MIGRATION = { 'drizzle/0001_a.sql': 'alter table a add column b text not null;' }

it('skips a backend without a database, even with SQL files in drizzle/', () => {
	expect(unsafeMigrations(createProject({ ...BACKEND, database: false }, MIGRATION))).toMatchObject({
		status: 'skipped',
		reason: 'No database',
	})
})

it.each([BACKEND, WAKU])('looks for new migrations in an app with a database: $kind', config => {
	expect(unsafeMigrations(createProject({ ...config, database: true }, {}))).toMatchObject({
		status: 'skipped',
		reason: 'No new migrations',
	})
})
