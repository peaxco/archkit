import { z } from 'zod'

const id = z.uuid()

export const orderItemSchema = z.discriminatedUnion('status', [
	z.object({ status: z.literal('active'), id }),
	z.object({ status: z.literal('archived'), id, archivedAt: z.date() }),
])
