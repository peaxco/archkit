import type { Services } from '@/types/services.ts'

import type { OrderItem } from '../index.ts'

/** Answers from its input until the data has a source: an upstream API, through a client in Services. */
export function getOrderItem(_services: Services, id: string): Promise<OrderItem> {
	return Promise.resolve({ status: 'active', id })
}
