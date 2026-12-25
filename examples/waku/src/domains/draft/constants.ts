import { defineErrors } from '@/lib/errors/index.ts'

export const draftError = defineErrors({
	DRAFT_NOT_FOUND: 404,
	DRAFT_ALREADY_SENT: 409,
})
