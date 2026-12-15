import { notReachable } from '@/utils/notReachable.ts'

import { OrderItemCard } from '../../components/OrderItemCard.tsx'
import { useOrderItem } from '../../hooks/useOrderItem.ts'

type Props = { readonly id: string }

export function OrderItemOverview({ id }: Props) {
	const query = useOrderItem(id)
	switch (query.status) {
		case 'pending':
			return <p role="status">Loading…</p>
		case 'error':
			return <p role="alert">This could not be loaded.</p>
		case 'success':
			return <OrderItemCard orderItem={query.data} />
		default:
			return notReachable(query)
	}
}
