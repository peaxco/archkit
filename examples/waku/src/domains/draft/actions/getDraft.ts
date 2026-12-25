import type { Caller } from '@/types/caller.ts'
import type { Services } from '@/types/services.ts'

import { draftError } from '../constants.ts'
import { findDraft } from '../models/findDraft.ts'
import type { Draft } from '../index.ts'

/** Somebody else's draft is not found either, so that nobody learns which ones exist. */
export async function getDraft(caller: Caller, { db }: Services, id: string): Promise<Draft> {
	const draft = await findDraft(db, id)
	if (draft === null || draft.ownerId !== caller.userId) {
		throw draftError('DRAFT_NOT_FOUND')
	}
	return draft
}
