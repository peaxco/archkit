import { createLogger } from '@/lib/logger/index.ts'
import { createUpstream } from '@/lib/upstream/index.ts'
import type { LogLevel } from '@/lib/logger/index.ts'
import type { Services } from '@/types/services.ts'

type Settings = {
	readonly DATABASE_URL: string
	readonly BILLING_URL: string
	readonly LOG_LEVEL: LogLevel
}

type Opened = { readonly services: Services; readonly close: () => Promise<void> }

/** What the actions get for one request, and how to close what they opened. withRequestScope.ts does both. */
export async function createServices(settings: Settings): Promise<Opened> {
	// Loaded here, because waku build runs this app in Node, where the module that postgres connects with is missing.
	const { connect } = await import('@/db/connect.ts')
	const { db, close } = connect(settings.DATABASE_URL)
	const services = { db, log: createLogger(settings.LOG_LEVEL), billing: createUpstream(settings.BILLING_URL) }
	return { services, close }
}
