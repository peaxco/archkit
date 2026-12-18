import { z } from 'zod'

import type { Caller } from '@/types/caller.ts'
import type { Services } from '@/types/services.ts'

import { findSession } from '../models/findSession.ts'

const token = z.uuid()

/** The user whose session this is. Null for anything else, also for a token that can't be a session's ID. */
export async function identifyCaller({ db }: Services, sessionId: string): Promise<Caller | null> {
	if (!token.safeParse(sessionId).success) {
		return null
	}
	const session = await findSession(db, sessionId)
	return session === null ? null : { kind: 'user', userId: session.userId }
}
