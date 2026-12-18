import { defineErrors } from '@/lib/errors/index.ts'

export const FIRST_ORDER_ITEM = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

export const orderItemError = defineErrors({
	ORDER_ITEM_NOT_FOUND: 404,
})
