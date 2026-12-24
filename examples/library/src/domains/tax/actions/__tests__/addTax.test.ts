import { expect, it } from 'vitest'

import { addTax } from '../addTax.ts'

it.each([
	[1000, 1900, { net: 1000, tax: 190, gross: 1190 }],
	[999, 770, { net: 999, tax: 77, gross: 1076 }],
	[500, 0, { net: 500, tax: 0, gross: 500 }],
])('adds to %i the tax of rate %i', (net, rate, price) => {
	expect(addTax(net, rate)).toEqual(price)
})
