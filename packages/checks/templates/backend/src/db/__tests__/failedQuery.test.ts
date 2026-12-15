import type { SQL } from 'drizzle-orm'
import { sql } from 'drizzle-orm'
import { expect, it } from 'vitest'

import { describeError } from '#src/lib/logger/describeError.ts'
import { createTestDb } from '#src/testing/createTestDb.ts'

/** What ends up in the log when a query fails. */
const logged = async (query: SQL) => {
	const db = await createTestDb()
	return describeError(await db.execute(query).catch((error: unknown) => error))
}

it('says which query failed and why, without its values', async () => {
	const line = await logged(sql`select * from nothing where token = ${'my-secret'}`)
	expect(line).toMatchObject({
		message: 'Failed query: select * from nothing where token = $1',
		stack: expect.stringMatching(/^\s+at /),
		cause: { code: '42P01', message: 'relation "nothing" does not exist' },
	})
	expect(JSON.stringify(line)).not.toContain('my-secret')
})

it('leaves out a value that Postgres repeats', async () => {
	const line = await logged(sql`select ${'my-secret'}::uuid`)
	expect(line).toMatchObject({ cause: { code: '22P02', message: 'A value does not fit its column' } })
	expect(JSON.stringify(line)).not.toContain('my-secret')
})
