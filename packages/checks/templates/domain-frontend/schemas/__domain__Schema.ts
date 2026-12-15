import { z } from 'zod'

const id = z.uuid()

/** Only the fields this app shows. The backend may send more. */
export const __domain__Schema = z.discriminatedUnion('status', [
	z.object({ status: z.literal('active'), id }),
	z.object({ status: z.literal('archived'), id, archivedAt: z.coerce.date() }),
])
