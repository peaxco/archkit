import { z } from 'zod'

export const jobSchema = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('sendUserDisabledEmail'), userId: z.uuid() }),
])
