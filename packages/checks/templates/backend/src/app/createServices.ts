import { createLogger } from '@/lib/logger/createLogger.ts'
import type { LogLevel } from '@/lib/logger/createLogger.ts'
import type { Services } from '@/types/services.ts'

type Settings = { readonly LOG_LEVEL: LogLevel }

/** What the actions get. server.ts makes them. */
export function createServices(settings: Settings): Services {
	return { log: createLogger(settings.LOG_LEVEL) }
}
