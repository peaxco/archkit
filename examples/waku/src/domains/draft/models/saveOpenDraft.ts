import { and, eq } from 'drizzle-orm'

import type { Db } from '@/db/db.ts'

import { draftSchema } from '../schemas/draftSchema.ts'
import type { Draft, DraftChange } from '../index.ts'

import { draftTable } from './draftTable.ts'

/** Gives null when it isn't open any more, for example because it was sent a moment ago. */
export async function saveOpenDraft(db: Db, { id, subject, body }: DraftChange): Promise<Draft | null> {
	const [row] = await db
		.update(draftTable)
		.set({ subject, body })
		.where(and(eq(draftTable.id, id), eq(draftTable.status, 'open')))
		.returning()
	return row === undefined ? null : draftSchema.parse(row)
}
