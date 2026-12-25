import type { Services } from '@/types/services.ts'

import { orderItemSchema } from '../schemas/orderItemSchema.ts'
import type { OrderItem } from '../index.ts'

/** The same for every visitor, so a minute old is fine. */
export function fetchOrderItem({ orders }: Services, id: string): Promise<OrderItem> {
	return orders.read(`orderItem/${id}`, orderItemSchema, { cacheSeconds: 60 })
}
