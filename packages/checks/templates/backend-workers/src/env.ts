import { env as bindings } from 'cloudflare:workers'
import { z } from 'zod'

import { webOriginSchema } from './lib/validation/webOriginSchema.ts'

const envSchema = z.object({
	DATABASE_URL: z.url(),
	WEB_ORIGIN: webOriginSchema,
	LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
})

export type Env = z.infer<typeof envSchema>

let parsed: Env | null = null

/** Parsed on first use, because a Worker has no startup of its own. Only main.ts imports this. */
export function getEnv(): Env {
	parsed ??= envSchema.parse(bindings)
	return parsed
}
