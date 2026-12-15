import { connect } from '@/db/connect.ts'
import { createLogger } from '@/lib/logger/createLogger.ts'
import type { LogLevel } from '@/lib/logger/createLogger.ts'
import type { Services } from '@/types/services.ts'

type Settings = { readonly DATABASE_URL: string; readonly LOG_LEVEL: LogLevel }

type Opened = { readonly services: Services; readonly close: () => Promise<void> }

/** What the actions get for one request, and how to close its connection afterwards. server.ts does both. */
export function createServices(settings: Settings): Opened {
	const { db, close } = connect(settings.DATABASE_URL)
	return { services: { db, log: createLogger(settings.LOG_LEVEL) }, close }
}
