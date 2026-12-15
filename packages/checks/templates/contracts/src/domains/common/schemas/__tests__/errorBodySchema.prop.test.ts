import { fc, test } from '@fast-check/vitest'
import { expect } from 'vitest'

import { errorBodySchema } from '../errorBodySchema.ts'

test.prop([fc.string(), fc.string()])('keeps the code and drops what else the backend sent', (code, detail) => {
	expect(errorBodySchema.parse({ code, detail })).toEqual({ code })
})

test.prop([fc.oneof(fc.integer(), fc.constant(null), fc.constant(undefined))])(
	'refuses a code that is no text',
	code => {
		expect(errorBodySchema.safeParse({ code }).success).toBe(false)
	},
)
