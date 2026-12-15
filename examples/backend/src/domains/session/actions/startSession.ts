import type { Services } from '@/types/services.ts'

import { insertSession } from '../models/insertSession.ts'
import type { Session } from '../index.ts'

export async function startSession({ db }: Services, userId: string): Promise<Session> {
	return insertSession(db, userId)
}
