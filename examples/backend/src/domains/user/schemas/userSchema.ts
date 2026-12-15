import { z } from 'zod'

const base = { id: z.uuid(), email: z.email() }

/** Each status carries only what is true for it: an active user can't have a reason for being disabled. */
export const userSchema = z.discriminatedUnion('status', [
	z.object({ status: z.literal('pendingConfirmation'), ...base }),
	z.object({ status: z.literal('active'), ...base }),
	z.object({ status: z.literal('disabled'), ...base, disabledReason: z.enum(['abuse', 'userRequest']) }),
])
