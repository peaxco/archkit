import { createLogger } from '@/lib/logger/createLogger.ts'
import type { Services } from '@/types/services.ts'

/** Pass these to an action to test it without HTTP. */
export function createTestServices(): Promise<Services> {
	return Promise.resolve({ log: createLogger('silent') })
}
