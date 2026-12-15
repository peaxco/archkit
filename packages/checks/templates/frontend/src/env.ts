import { z } from 'zod'

/** Everything here ends up in the browser. Never add a secret. */
const envSchema = z.object({
	VITE_API_URL: z.url({ protocol: /^https?$/ }),
	VITE_LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
})

type Env = z.infer<typeof envSchema>

let parsed: Env | null = null

/** Parsed on first use, because vite.config.ts imports this file before import.meta.env exists. */
export function env(): Env {
	parsed ??= envSchema.parse(import.meta.env)
	return parsed
}

/** The build checks the variables with it. */
env.schema = envSchema
