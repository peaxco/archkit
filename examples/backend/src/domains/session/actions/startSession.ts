import { commonError } from '#src/lib/errors/commonError.ts'
import type { Actor } from '#src/types/actor.ts'
import type { Services } from '#src/types/services.ts'
import type { Session } from '../index.ts'
import { insertSession } from '../models/insertSession.ts'

/** Only the sign-in job may do this: nobody starts a session for themselves without proving who they are. */
export async function startSession(actor: Actor, { db }: Services, userId: string): Promise<Session> {
	if (actor.kind !== 'system') throw commonError('FORBIDDEN')
	return insertSession(db, userId)
}
