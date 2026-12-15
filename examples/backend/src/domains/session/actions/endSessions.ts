import { commonError } from '#src/lib/errors/commonError.ts'
import type { Actor } from '#src/types/actor.ts'
import type { Services } from '#src/types/services.ts'
import { deleteSessions } from '../models/deleteSessions.ts'
import { mayManageSessions } from '../utils/mayManageSessions.ts'

export async function endSessions(actor: Actor, { db }: Services, userId: string): Promise<void> {
	if (!mayManageSessions(actor, userId)) throw commonError('FORBIDDEN')
	await deleteSessions(db, userId)
}
