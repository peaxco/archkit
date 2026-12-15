import type { Services } from '@/types/services.ts'

import { findSessions } from '../models/findSessions.ts'
import type { Session } from '../index.ts'

export async function listSessions({ db }: Services, userId: string): Promise<Session[]> {
	return findSessions(db, userId)
}
