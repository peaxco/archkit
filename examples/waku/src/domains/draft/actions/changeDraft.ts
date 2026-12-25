import type { Caller } from '@/types/caller.ts'
import type { Services } from '@/types/services.ts'

import { draftError } from '../constants.ts'
import { saveOpenDraft } from '../models/saveOpenDraft.ts'
import type { Draft, DraftChange } from '../index.ts'

import { getDraft } from './getDraft.ts'

export async function changeDraft(caller: Caller, services: Services, change: DraftChange): Promise<Draft> {
	await getDraft(caller, services, change.id)
	const changed = await saveOpenDraft(services.db, change)
	if (changed === null) {
		throw draftError('DRAFT_ALREADY_SENT')
	}
	return changed
}
