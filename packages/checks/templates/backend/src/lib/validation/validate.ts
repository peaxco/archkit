import { zValidator } from '@hono/zod-validator'
import type { ValidationTargets } from 'hono'
import type { z } from 'zod'

import { commonError } from '../errors/commonError.ts'

/** Parses one part of the request: json, form, query, param, header (its names in lower case) or cookie. A failure says which fields are wrong, never their values. */
export function validate<Schema extends z.ZodType, In extends keyof ValidationTargets>(target: In, schema: Schema) {
	return zValidator(target, schema, (result, c) => {
		if (result.success) {
			return
		}
		const issues = result.error.issues.map(({ path, code }) => ({ path: path.join('.'), code }))
		const { code, status } = commonError('VALIDATION_FAILED')
		return c.json({ code, issues }, status)
	})
}
