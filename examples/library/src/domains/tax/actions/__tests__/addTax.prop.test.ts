import { fc, test } from '@fast-check/vitest'
import { expect } from 'vitest'

import { addTax } from '../addTax.ts'

const amount = fc.integer({ min: 0, max: 100_000_000 })
const rate = fc.integer({ min: 0, max: 10_000 })

test.prop([amount, rate])('gives whole numbers that add up, for any amount and rate', (net, taxRate) => {
	const price = addTax(net, taxRate)
	expect(Number.isInteger(price.tax)).toBe(true)
	expect(price.net + price.tax).toBe(price.gross)
})
