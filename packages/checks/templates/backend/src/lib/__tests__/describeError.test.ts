import { expect, it } from 'vitest'

import { AppError } from '../errors/AppError.ts'
import { describeError } from '../logger/describeError.ts'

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
