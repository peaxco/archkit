import { QueryCache, QueryClient } from '@tanstack/react-query'

import { ApiError } from '../http/ApiError.ts'
import { log } from '../logger/log.ts'

const RETRIES = 2

export function createQueryClient(): QueryClient {
	return new QueryClient({
		queryCache: new QueryCache({
			onError: (error, { queryKey }) => log.error({ err: error, queryKey }, 'query failed'),
		}),
		defaultOptions: {
			queries: {
				// A refusal stays a refusal, so only an unreachable backend is worth another try.
				retry: (count, error) =>
					count < RETRIES && error instanceof ApiError && error.failure.kind === 'unreachable',
			},
		},
	})
}
