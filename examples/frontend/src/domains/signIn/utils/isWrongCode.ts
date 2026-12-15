import { ApiError } from '#src/lib/http/ApiError.ts'

/** Anything else, such as no connection, says nothing about the code: the person can try the same one again. */
export function isWrongCode(error: unknown): boolean {
	return error instanceof ApiError && error.failure.kind === 'rejected' && error.failure.code === 'WRONG_CODE'
}
