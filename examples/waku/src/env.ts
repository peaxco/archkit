import { getEnv } from 'waku'
import { z } from 'zod'

const envSchema = z.object({
	DATABASE_URL: z.url(),
	BILLING_URL: z.url(),
	LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
})

type Env = z.infer<typeof envSchema>

let parsed: Env | null = null

/** Parsed on first use, because Waku knows the variables only once a request is there. Only src/app imports this. */
export function env(): Env {
	parsed ??= envSchema.parse(Object.fromEntries(Object.keys(envSchema.shape).map(name => [name, getEnv(name)])))
	return parsed
}
