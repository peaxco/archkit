import { expect, it } from 'vitest'

import { userSchema } from '../userSchema.ts'

it('rejects an invalid email', () => {
	const user = { status: 'active', id: 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11', email: 'not an email' }
	expect(userSchema.safeParse(user).success).toBe(false)
})
