import { createLogger } from '@/lib/logger/index.ts'
import type { LogLevel } from '@/lib/logger/index.ts'
import type { Services } from '@/types/services.ts'

type Settings = { readonly LOG_LEVEL: LogLevel }

type Opened = { readonly services: Services; readonly close: () => Promise<void> }

/** What the actions get for one request, and how to close what they opened. withRequestScope.ts does both. */
export function createServices(settings: Settings): Promise<Opened> {
	return Promise.resolve({ services: { log: createLogger(settings.LOG_LEVEL) }, close: () => Promise.resolve() })
}
