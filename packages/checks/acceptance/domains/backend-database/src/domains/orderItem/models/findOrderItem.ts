import { eq } from 'drizzle-orm'

import type { Db } from '@/db/db.ts'

import { orderItemSchema } from '../schemas/orderItemSchema.ts'
import type { OrderItem } from '../index.ts'

import { orderItemTable } from './orderItemTable.ts'

export async function findOrderItem(db: Db, id: string): Promise<OrderItem | null> {
	const [row] = await db.select().from(orderItemTable).where(eq(orderItemTable.id, id))
	return row === undefined ? null : orderItemSchema.parse(row)
}
