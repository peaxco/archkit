/** What a buyer pays, in the smallest unit of the currency. */
export type TaxedPrice = {
	readonly net: number
	readonly tax: number
	readonly gross: number
}
