import { useMutation, useQueryClient } from '@tanstack/react-query'

import { changeEmail } from '../api/changeEmail.ts'
import { userKey } from '../constants/userKey.ts'

export function useChangeEmail(id: string) {
	const queries = useQueryClient()
	return useMutation({
		mutationFn: (email: string) => changeEmail(id, email),
		onSuccess: user => queries.setQueryData(userKey(id), user),
	})
}
