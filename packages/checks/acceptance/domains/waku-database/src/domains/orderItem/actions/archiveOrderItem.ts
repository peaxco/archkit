import type { Services } from '@/types/services.ts'

import { orderItemError } from '../constants.ts'
import { archiveOrderItemRow } from '../models/archiveOrderItemRow.ts'
import type { OrderItem } from '../index.ts'

export async function archiveOrderItem({ db }: Services, id: string): Promise<OrderItem> {
	const archived = await archiveOrderItemRow(db, id, new Date())
	if (archived === null) {
		throw orderItemError('ORDER_ITEM_NOT_FOUND')
	}
	return archived
}
