import { createLogger } from '#src/lib/logger/createLogger.ts'
import type { Services } from '#src/types/services.ts'
import { createTestDb } from './createTestDb.ts'

/** Pass these to an action to test it without HTTP. */
export async function createTestServices(): Promise<Services> {
	return { db: await createTestDb(), log: createLogger('silent') }
}
