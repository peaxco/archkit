import { useQuery } from '@tanstack/react-query'

import { fetchUser } from '../api/fetchUser.ts'
import { userKey } from '../constants/userKey.ts'

export function useUser(id: string) {
	return useQuery({ queryKey: userKey(id), queryFn: ({ signal }) => fetchUser(id, signal) })
}
