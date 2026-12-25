import type { z } from 'zod'

import type { orderItemSchema } from './schemas/orderItemSchema.ts'

export type OrderItem = z.infer<typeof orderItemSchema>
