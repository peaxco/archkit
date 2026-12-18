import type { Services } from '@/types/services.ts'

import { insertSession } from '../models/insertSession.ts'
import type { Session } from '../index.ts'

// fallow-ignore-next-line test-only-export -- Signing in calls this, and the example leaves out how people sign in.
export async function startSession({ db }: Services, userId: string): Promise<Session> {
	return insertSession(db, userId)
}
