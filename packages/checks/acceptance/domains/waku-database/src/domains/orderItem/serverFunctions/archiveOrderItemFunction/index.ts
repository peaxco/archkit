'use server'

import { z } from 'zod'

import { answer } from '@/lib/answer/index.ts'
import type { Answer } from '@/lib/answer/index.ts'

import { archiveOrderItem } from '../../actions/archiveOrderItem.ts'
import type { OrderItem } from '../../index.ts'

const idSchema = z.uuid()

export async function archiveOrderItemFunction(input: string): Promise<Answer<OrderItem>> {
	const id = idSchema.parse(input)
	return answer(async ({ services, refresh }) => {
		const archived = await archiveOrderItem(services, id)
		refresh()
		return archived
	})
}
