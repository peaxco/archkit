import { z } from 'zod'

import { ApiError } from './ApiError.ts'

/** The backend's refusals carry a code. Nothing else of the body is read. */
const errorBodySchema = z.object({ code: z.string() })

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
