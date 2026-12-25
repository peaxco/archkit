import { z } from 'zod'

import { AppError } from '@/lib/errors/index.ts'
import { requestScope } from '@/lib/request/index.ts'

import { fetchOrderItem } from '../../upstream/fetchOrderItem.ts'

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
	const orderItem = await fetchOrderItem(services, address.data).catch((error: unknown) => {
		if (error instanceof AppError) {
			return error
		}
		throw error
	})
	if (orderItem instanceof AppError) {
		if (orderItem.status === 404) {
			notFound()
			return null
		}
		return (
			<main>
				<title>Order item</title>
				<h1>Order item</h1>
				<p role="alert">This could not be loaded.</p>
			</main>
		)
	}
	return (
		<main>
			<title>Order item</title>
			<h1>Order item</h1>
			<p>{orderItem.status === 'active' ? 'Active' : 'Archived'}</p>
		</main>
	)
}
