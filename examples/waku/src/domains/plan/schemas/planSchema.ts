import { z } from 'zod'

/** Only what this app shows. The service may send more. */
export const planSchema = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('free'), name: z.string() }),
	z.object({ kind: z.literal('paid'), name: z.string(), priceInCents: z.int().positive() }),
])
