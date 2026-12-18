import { expect, it } from 'vitest'

import { defineErrors } from '../defineErrors.ts'

const bookError = defineErrors({ BOOK_NOT_FOUND: 404, BOOK_ALREADY_LENT: 409 })

it('gives each code its status, and keeps the cause', () => {
	const cause = new Error('duplicate key')
	expect(bookError('BOOK_ALREADY_LENT', cause)).toMatchObject({ code: 'BOOK_ALREADY_LENT', status: 409, cause })
	expect(bookError('BOOK_NOT_FOUND').status).toBe(404)
})

it('lists its codes', () => {
	expect(bookError.codes).toEqual(['BOOK_NOT_FOUND', 'BOOK_ALREADY_LENT'])
})
