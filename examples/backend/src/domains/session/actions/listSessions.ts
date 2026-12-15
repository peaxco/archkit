import { commonError } from '#src/lib/errors/commonError.ts'
import type { Actor } from '#src/types/actor.ts'
import type { Services } from '#src/types/services.ts'
import type { Session } from '../index.ts'
import { findSessions } from '../models/findSessions.ts'
import { mayManageSessions } from '../utils/mayManageSessions.ts'

export async function listSessions(actor: Actor, { db }: Services, userId: string): Promise<Session[]> {
	if (!mayManageSessions(actor, userId)) throw commonError('FORBIDDEN')
	return findSessions(db, userId)
}
