import { defineErrors } from '#src/lib/errors/defineErrors.ts'

export const userError = defineErrors({
	USER_NOT_FOUND: 404,
	USER_ALREADY_DISABLED: 409,
	UNABLE_TO_UPDATE_DISABLED_USER: 409,
})
