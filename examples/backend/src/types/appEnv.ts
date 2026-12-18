import type { Caller } from './caller.ts'
import type { Services } from './services.ts'

/** Values that middleware sets for every route. */
export type AppEnv = { Variables: { services: Services; requestId: string; caller: Caller } }
