import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { expect, it } from 'vitest'

import { AppError } from '#src/lib/errors/AppError.ts'
import { commonError } from '#src/lib/errors/commonError.ts'
import type { Logger } from '#src/lib/logger/createLogger.ts'
import { createTestServices } from '#src/testing/createTestServices.ts'
import type { AppEnv } from '#src/types/appEnv.ts'
import { handleError } from '../handleError.ts'

const answerTo = async (error: Error) => {
	const lines: unknown[] = []
	const testServices = await createTestServices()
	const log: Logger = {
		...testServices.log,
		warn: first => lines.push(['warn', first]),
		error: first => lines.push(['error', first]),
	}
	const services = { ...testServices, log }
	const app = new Hono<AppEnv>()
		.use(async (c, next) => {
			c.set('services', services)
			await next()
		})
		.get('/', () => {
			throw error
		})
		.onError(handleError)
	const response = await app.request('/')
	return { answer: { status: response.status, body: await response.json() }, lines }
}

it.each([
	['a known failure', commonError('FORBIDDEN'), { status: 403, body: { code: 'FORBIDDEN' } }],
	['a body that is not JSON', new HTTPException(400), { status: 400, body: { code: 'MALFORMED_REQUEST' } }],
	['a surprise, without leaking it', new Error('secret'), { status: 500, body: { code: 'INTERNAL_ERROR' } }],
])('answers %s', async (_name, error, expected) => {
	expect((await answerTo(error)).answer).toEqual(expected)
})

it('logs why something of ours failed, and a refusal only with its code', async () => {
	const outage = new AppError('PAYMENT_UNAVAILABLE', 502, new Error('timeout'))
	const conflict = new AppError('NAME_TAKEN', 409, new Error('duplicate key'))
	expect((await answerTo(outage)).lines).toEqual([['error', { code: outage.code, err: outage }]])
	expect((await answerTo(conflict)).lines).toEqual([['warn', { code: conflict.code, err: conflict }]])
	expect((await answerTo(commonError('FORBIDDEN'))).lines).toEqual([['warn', { code: 'FORBIDDEN' }]])
})
