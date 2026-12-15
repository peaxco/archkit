/** Codes any endpoint can answer with, and their HTTP status. A body that is too big is a MALFORMED_REQUEST with 413. */
export const commonErrors = {
	MALFORMED_REQUEST: 400,
	UNAUTHENTICATED: 401,
	FORBIDDEN: 403,
	NOT_FOUND: 404,
	VALIDATION_FAILED: 422,
	INTERNAL_ERROR: 500,
} as const
