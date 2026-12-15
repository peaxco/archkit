import { notReachable } from '@/utils/notReachable.ts'

/** What went wrong with a request: the backend said no, or it never answered. */
type Failure =
	{ readonly kind: 'rejected'; readonly status: number; readonly code: string } | { readonly kind: 'unreachable' }

export class ApiError extends Error {
	readonly failure: Failure

	constructor(failure: Failure, cause: unknown) {
		super(describeFailure(failure), { cause })
		this.name = 'ApiError'
		this.failure = failure
	}
}

function describeFailure(failure: Failure): string {
	switch (failure.kind) {
		case 'rejected':
			return `${failure.status} ${failure.code}`
		case 'unreachable':
			return 'The backend did not answer'
		default:
			return notReachable(failure)
	}
}
