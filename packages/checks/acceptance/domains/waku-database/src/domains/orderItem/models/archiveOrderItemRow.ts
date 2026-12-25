import { and, eq } from 'drizzle-orm'

import type { Db } from '@/db/db.ts'

import { orderItemSchema } from '../schemas/orderItemSchema.ts'
import type { OrderItem } from '../index.ts'

import { orderItemTable } from './orderItemTable.ts'

/** Gives null when there is no active one with this id. */
export async function archiveOrderItemRow(db: Db, id: string, archivedAt: Date): Promise<OrderItem | null> {
	const [row] = await db
		.update(orderItemTable)
		.set({ status: 'archived', archivedAt })
		.where(and(eq(orderItemTable.id, id), eq(orderItemTable.status, 'active')))
		.returning()
	return row === undefined ? null : orderItemSchema.parse(row)
}
