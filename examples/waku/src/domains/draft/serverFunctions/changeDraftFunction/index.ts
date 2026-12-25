'use server'

import type { z } from 'zod'

import { answer } from '@/lib/answer/index.ts'
import type { Answer } from '@/lib/answer/index.ts'

import { changeDraft } from '../../actions/changeDraft.ts'
import { changeDraftSchema } from '../../schemas/draftSchema.ts'
import type { Draft } from '../../index.ts'

export async function changeDraftFunction(input: z.input<typeof changeDraftSchema>): Promise<Answer<Draft>> {
	const change = changeDraftSchema.parse(input)
	return answer(async ({ caller, services, refresh }) => {
		const draft = await changeDraft(await caller(), services, change)
		refresh()
		return draft
	})
}
