import { expect, it } from 'vitest'

import { formatPrice } from '../formatPrice.ts'

it.each([
	[1999, 'EUR', '€19.99'],
	[1999, 'JPY', '¥1,999'],
	[-5, 'USD', '-$0.05'],
])('writes %i %s as %s', (amount, currency, text) => {
	expect(formatPrice(amount, currency, 'en-US')).toBe(text)
})
