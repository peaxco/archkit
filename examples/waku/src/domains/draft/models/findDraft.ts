import { eq } from 'drizzle-orm'

import type { Db } from '@/db/db.ts'

import { draftSchema } from '../schemas/draftSchema.ts'
import type { Draft } from '../index.ts'

import { draftTable } from './draftTable.ts'

export async function findDraft(db: Db, id: string): Promise<Draft | null> {
	const [row] = await db.select().from(draftTable).where(eq(draftTable.id, id))
	return row === undefined ? null : draftSchema.parse(row)
}
