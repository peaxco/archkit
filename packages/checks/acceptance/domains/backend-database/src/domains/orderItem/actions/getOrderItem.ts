import type { Services } from '@/types/services.ts'

import { orderItemError } from '../constants/orderItemError.ts'
import { findOrderItem } from '../models/findOrderItem.ts'
import type { OrderItem } from '../index.ts'

export async function getOrderItem({ db }: Services, id: string): Promise<OrderItem> {
	const found = await findOrderItem(db, id)
	if (found === null) {
		throw orderItemError('ORDER_ITEM_NOT_FOUND')
	}
	return found
}
