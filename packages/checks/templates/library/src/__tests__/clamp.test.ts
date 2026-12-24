import { expect, it } from 'vitest'

import { clamp } from '../clamp.ts'

it.each([
	[-1, 0],
	[5, 5],
	[11, 10],
])('keeps %i between 0 and 10, as %i', (value, kept) => {
	expect(clamp(value, 0, 10)).toBe(kept)
})
