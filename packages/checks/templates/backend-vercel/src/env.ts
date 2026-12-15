import { z } from 'zod'

import { webOriginSchema } from './lib/validation/webOriginSchema.ts'

const envSchema = z.object({
	// {{databaseUrl}}
	WEB_ORIGIN: webOriginSchema,
	LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
})

type Env = z.infer<typeof envSchema>

let parsed: Env | null = null

/** Parsed on the first request, so a wrong variable shows in that request's log. Only server.ts imports this. */
export function env(): Env {
	parsed ??= envSchema.parse(process.env)
	return parsed
}
