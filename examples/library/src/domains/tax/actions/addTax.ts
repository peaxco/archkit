import { FULL_RATE } from '../constants.ts'
import type { TaxedPrice } from '../index.ts'

/** The rate comes from the caller: which one holds depends on the country, and a library can't know it. */
export function addTax(net: number, rate: number): TaxedPrice {
	const tax = Math.round((net * rate) / FULL_RATE)
	return { net, tax, gross: net + tax }
}
