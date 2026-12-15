import { errorBodySchema } from '@{{name}}/contracts/common/schemas/errorBodySchema.ts'

import { ApiError } from './ApiError.ts'

/** A failed call as an error the UI can handle by its kind and code. */
export function toApiError(error: {
	readonly response?: { readonly status: number; readonly data: unknown } | undefined
}): ApiError {
	if (error.response === undefined) {
		return new ApiError({ kind: 'unreachable' }, error)
	}
	const { status, data } = error.response
	const body = errorBodySchema.safeParse(data)
	return new ApiError({ kind: 'rejected', status, code: body.success ? body.data.code : 'UNKNOWN_ERROR' }, error)
}
