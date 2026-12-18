import type { Services } from '@/types/services.ts'

import { FIRST_ORDER_ITEM, orderItemError } from '../constants.ts'
import type { OrderItem } from '../index.ts'

/** Knows one until the data has a source: an upstream API, through a client in Services. */
export function getOrderItem(_services: Services, id: string): Promise<OrderItem> {
	if (id !== FIRST_ORDER_ITEM) {
		throw orderItemError('ORDER_ITEM_NOT_FOUND')
	}
	return Promise.resolve({ status: 'active', id })
}
