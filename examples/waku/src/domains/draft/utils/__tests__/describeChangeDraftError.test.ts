import { expect, it } from 'vitest'

import { describeChangeDraftError } from '../index.ts'

it.each([
	['UNAUTHENTICATED', 'Sign in again to save this.'],
	['DRAFT_ALREADY_SENT', 'This was sent already, so it can’t be changed any more.'],
	['SOMETHING_NEW', 'This could not be saved. Please try again.'],
])('explains %s', (code, text) => {
	expect(describeChangeDraftError(code)).toBe(text)
})
