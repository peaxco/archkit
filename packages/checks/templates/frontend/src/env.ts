import { z } from 'zod'

/** Everything here ends up in the browser. Never add a secret. */
export const envSchema = z.object({
	VITE_API_URL: z.url({ protocol: /^https?$/ }),
	VITE_LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
})

export type Env = z.infer<typeof envSchema>

let parsed: Env | null = null

export function getEnv(): Env {
	parsed ??= envSchema.parse(import.meta.env)
	return parsed
}
