import { expect, it } from 'vitest'

import { AppError, commonError } from '@/lib/errors/index.ts'
import { runInScope } from '@/lib/request/index.ts'
import { createTestScope } from '@/testing/createTestScope.ts'

import { answer } from '../answer.ts'

const answerTo = async (work: () => Promise<string>) => {
	const lines: unknown[] = []
	const { scope } = await createTestScope()
	const log = {
		...scope.services.log,
		warn: (first: unknown) => lines.push(['warn', first]),
		error: (first: unknown) => lines.push(['error', first]),
	}
	const services = { ...scope.services, log }
	return { result: await runInScope({ ...scope, services }, () => answer(work)), lines }
}

it('gives back what the work returns', async () => {
	expect(await answerTo(() => Promise.resolve('saved'))).toEqual({
		result: { status: 'done', data: 'saved' },
		lines: [],
	})
})

it.each([
	['a refusal', commonError('FORBIDDEN'), 'FORBIDDEN', 'warn'],
	['an outage', new AppError('PAYMENT_UNAVAILABLE', 502), 'PAYMENT_UNAVAILABLE', 'error'],
	['a surprise, without leaking it', new Error('secret'), 'INTERNAL_ERROR', 'error'],
])('answers %s with a code, and logs it', async (_name, error, code, level) => {
	expect(await answerTo(() => Promise.reject(error))).toEqual({
		result: { status: 'failed', code },
		lines: [[level, { code, err: error }]],
	})
})
