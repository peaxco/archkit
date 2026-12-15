import { connect } from '@/db/connect.ts'
import { createLogger } from '@/lib/logger/createLogger.ts'
import type { LogLevel } from '@/lib/logger/createLogger.ts'
import type { Services } from '@/types/services.ts'

type Settings = { readonly DATABASE_URL: string; readonly LOG_LEVEL: LogLevel }

/** What the actions get. server.ts makes them. */
export function createServices(settings: Settings): Services {
	return { db: connect(settings.DATABASE_URL), log: createLogger(settings.LOG_LEVEL) }
}
