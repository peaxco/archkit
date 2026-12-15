import { eq } from 'drizzle-orm'

import type { Db } from '#src/db/db.ts'
import type { __Domain__ } from '../index.ts'
import { __domain__Schema } from '../schemas/__domain__Schema.ts'
import { __domain__Table } from './__domain__Table.ts'

export async function find__Domain__(db: Db, id: string): Promise<__Domain__ | null> {
	const [row] = await db.select().from(__domain__Table).where(eq(__domain__Table.id, id))
	return row === undefined ? null : __domain__Schema.parse(row)
}
