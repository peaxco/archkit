import { fc, test } from '@fast-check/vitest'
import { expect } from 'vitest'

import { userSchema } from '../userSchema.ts'

const row = fc.record({
	id: fc.uuid({ version: 4 }),
	email: fc.constant('ada@example.com'),
	status: fc.constantFrom('pendingConfirmation', 'active', 'disabled'),
	disabledReason: fc.constantFrom('abuse', 'userRequest', null),
})

test.prop([row])('keeps a reason only for disabled users, and demands one there', row => {
	const result = userSchema.safeParse(row)
	expect(result.success).toBe(row.status !== 'disabled' || row.disabledReason !== null)
	if (result.success) {
		expect('disabledReason' in result.data).toBe(row.status === 'disabled')
	}
})
