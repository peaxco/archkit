import type { Actor } from './actor.ts'
import type { Services } from './services.ts'

/** Values that middleware sets for every route. */
export type AppEnv = { Variables: { actor: Actor; services: Services; requestId: string } }
