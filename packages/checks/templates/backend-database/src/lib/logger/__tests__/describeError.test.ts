import { sql } from 'drizzle-orm'
import { expect, it } from 'vitest'
import type { SQL } from 'drizzle-orm'

import { createTestDb } from '@/testing/createTestDb.ts'

import { AppError } from '../../errors/index.ts'
import { describeError } from '../describeError.ts'

/** What ends up in the log when a query fails. */
const logged = async (query: SQL) => {
	const db = await createTestDb()
	return describeError(await db.execute(query).catch((error: unknown) => error))
}

it('keeps the code and the cause of our own errors', () => {
	const error = new AppError('USER_NOT_FOUND', 404, new Error('reason'))
	expect(describeError(error)).toMatchObject({
		type: 'AppError',
		message: 'USER_NOT_FOUND',
		code: 'USER_NOT_FOUND',
		cause: { type: 'Error', message: 'reason' },
	})
})

it('survives an error that is its own cause', () => {
	const error = new Error('loop')
	error.cause = error
	expect(JSON.stringify(describeError(error)).match(/loop/g)).toHaveLength(6)
})

it('takes secrets out of the stack, also of a cause', () => {
	const frame = '    at fetch (https://a.b/?token=x1:1:2)'
	const cause = Object.assign(new Error('inner'), { stack: `Error: inner\n${frame}` })
	const error = Object.assign(new Error('outer', { cause }), { stack: `Error: outer\n${frame}` })
	const described = JSON.stringify(describeError(error))
	expect(described).not.toContain('x1')
	expect(described).toContain('at fetch (https://a.b/?token=[Redacted]:1:2)')
})

it('does not repeat something that is not an error', () => {
	expect(JSON.stringify(describeError('my-secret'))).not.toContain('my-secret')
})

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
