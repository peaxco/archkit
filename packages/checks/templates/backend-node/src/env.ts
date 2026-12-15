import { z } from 'zod'

import { webOriginSchema } from './lib/validation/webOriginSchema.ts'

const envSchema = z.object({
	DATABASE_URL: z.url(),
	WEB_ORIGIN: webOriginSchema,
	PORT: z.coerce.number().int().positive().default(3000),
	LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
})

/** Parsed once at startup: with a wrong variable the app never starts. Only main.ts imports this. */
export const env = envSchema.parse(process.env)
