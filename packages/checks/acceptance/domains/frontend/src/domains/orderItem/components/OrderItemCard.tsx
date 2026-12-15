import { notReachable } from '@/utils/notReachable.ts'

import type { OrderItem } from '../index.ts'

type Props = { readonly orderItem: OrderItem }

export function OrderItemCard({ orderItem }: Props) {
	return (
		<article>
			<h2>OrderItem</h2>
			<p>{describe(orderItem)}</p>
		</article>
	)
}

function describe(orderItem: OrderItem): string {
	switch (orderItem.status) {
		case 'active':
			return 'Active'
		case 'archived':
			return `Archived on ${orderItem.archivedAt.toISOString().slice(0, 10)}`
		default:
			return notReachable(orderItem)
	}
}
