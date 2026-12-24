import { expect, it } from 'vitest'

import { addTax, formatPrice } from '../index.ts'

it('shows a price with the tax that was added to it', () => {
	expect(formatPrice(addTax(1000, 1900).gross, 'EUR', 'en-US')).toBe('€11.90')
})
