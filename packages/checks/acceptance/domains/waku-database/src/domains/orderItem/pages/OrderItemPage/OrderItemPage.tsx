import { z } from 'zod'

import { AppError } from '@/lib/errors/index.ts'
import { requestScope } from '@/lib/request/index.ts'

import { getOrderItem } from '../../actions/getOrderItem.ts'
import { ArchiveOrderItem } from '../../features/index.ts'

/** The address is whatever a visitor typed. */
const idSchema = z.uuid()

type Props = { readonly params: { readonly id: string } }

export async function OrderItemPage({ params: { id } }: Props) {
	const { services, notFound } = requestScope()
	const address = idSchema.safeParse(id)
	if (!address.success) {
		notFound()
		return null
	}
	const orderItem = await getOrderItem(services, address.data).catch((error: unknown) => {
		if (error instanceof AppError && error.status === 404) {
			return null
		}
		throw error
	})
	if (orderItem === null) {
		notFound()
		return null
	}
	return (
		<main>
			<title>Order item</title>
			<h1>Order item</h1>
			<p>{orderItem.status === 'active' ? 'Active' : 'Archived'}</p>
			{orderItem.status === 'active' && <ArchiveOrderItem id={orderItem.id} />}
		</main>
	)
}
