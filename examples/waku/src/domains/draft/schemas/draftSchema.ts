import { z } from 'zod'

const texts = {
	subject: z.string().trim().min(1, 'Write a subject').max(200, 'Use at most 200 characters'),
	body: z.string(),
}

const saved = { id: z.uuid(), ownerId: z.uuid(), ...texts }

export const draftSchema = z.discriminatedUnion('status', [
	z.object({ status: z.literal('open'), ...saved }),
	z.object({ status: z.literal('sent'), ...saved, sentAt: z.date() }),
])

/** What the form sends. The server function reads it with the same schema, because anybody can call that. */
export const changeDraftSchema = z.object({ id: z.uuid(), ...texts })
