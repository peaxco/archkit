import { createLogger } from '@/lib/logger/index.ts'
import { createUpstream } from '@/lib/upstream/index.ts'
import type { Services } from '@/types/services.ts'

import { createTestDb } from './createTestDb.ts'

/** Pass these to an action to test it without HTTP. */
export async function createTestServices(): Promise<Services> {
	return { db: await createTestDb(), log: createLogger('silent'), billing: createUpstream('http://billing.test') }
}
