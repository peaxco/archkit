import { request } from '@/lib/http/index.ts'

import { orderItemSchema } from '../schemas/orderItemSchema.ts'
import type { OrderItem } from '../index.ts'

export async function fetchOrderItem(id: string, signal: AbortSignal): Promise<OrderItem> {
	return orderItemSchema.parse(await request({ url: `/orderItem/${id}`, signal }))
}
