import { useQuery } from '@tanstack/react-query'

import { fetchOrderItem } from '../api/fetchOrderItem.ts'

export function useOrderItem(id: string) {
	return useQuery({ queryKey: ['orderItem', id], queryFn: ({ signal }) => fetchOrderItem(id, signal) })
}
