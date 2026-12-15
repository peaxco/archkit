import type { Services } from '@/types/services.ts'

import { deleteSessions } from '../models/deleteSessions.ts'

export async function endSessions({ db }: Services, userId: string): Promise<void> {
	await deleteSessions(db, userId)
}
