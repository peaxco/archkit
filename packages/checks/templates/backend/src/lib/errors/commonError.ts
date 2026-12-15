import { defineErrors } from './defineErrors.ts'

export const commonError = defineErrors({
	MALFORMED_REQUEST: 400,
	UNAUTHENTICATED: 401,
	FORBIDDEN: 403,
	NOT_FOUND: 404,
	VALIDATION_FAILED: 422,
	INTERNAL_ERROR: 500,
})
