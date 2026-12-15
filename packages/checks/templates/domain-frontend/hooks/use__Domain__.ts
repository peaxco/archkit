import { useQuery } from '@tanstack/react-query'

import { fetch__Domain__ } from '../api/fetch__Domain__.ts'

export function use__Domain__(id: string) {
	return useQuery({ queryKey: ['__domain__', id], queryFn: ({ signal }) => fetch__Domain__(id, signal) })
}
