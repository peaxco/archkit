/** An amount in the smallest unit of its currency, such as cents, as a person reads it. */
export function formatPrice(amount: number, currency: string, locale: string): string {
	const format = new Intl.NumberFormat(locale, { style: 'currency', currency })
	const digits = format.resolvedOptions().maximumFractionDigits ?? 0
	return format.format(amount / 10 ** digits)
}
