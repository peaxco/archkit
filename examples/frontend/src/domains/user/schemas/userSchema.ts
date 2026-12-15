import { z } from 'zod'

const base = { id: z.uuid(), email: z.email() }

/** Only the fields this app shows. The backend may send more. */
export const userSchema = z.discriminatedUnion('status', [
	z.object({ status: z.literal('pendingConfirmation'), ...base }),
	z.object({ status: z.literal('active'), ...base }),
	z.object({ status: z.literal('disabled'), ...base, disabledReason: z.enum(['abuse', 'userRequest']) }),
])
