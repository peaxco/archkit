import { expect, it } from 'vitest'

import { mayManageUser } from '../mayManageUser.ts'

it('lets a user manage their own account only', () => {
	const caller = { kind: 'user', userId: 'ada' } as const
	expect(mayManageUser(caller, 'ada')).toBe(true)
	expect(mayManageUser(caller, 'bob')).toBe(false)
})
