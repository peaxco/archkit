import { expect, it, vi } from 'vitest'

import { createTestServices } from '#src/testing/createTestServices.ts'
import type { Actor } from '#src/types/actor.ts'
import { findUser } from '../../models/findUser.ts'
import { getUser } from '../getUser.ts'

vi.mock('../../models/findUser.ts', () => ({ findUser: vi.fn() }))

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const ADMIN: Actor = { kind: 'admin', userId: 'admin-1' }

it('gets a user without errors', async () => {
	vi.mocked(findUser).mockResolvedValue({ id: ID, email: 'ada@example.com', status: 'active' })
	await getUser(ADMIN, await createTestServices(), ID)
})

it('returns the user from the database', async () => {
	vi.mocked(findUser).mockResolvedValue({ id: ID, email: 'ada@example.com', status: 'active' })
	expect(await getUser(ADMIN, await createTestServices(), ID)).toEqual({
		id: ID,
		email: 'ada@example.com',
		status: 'active',
	})
})
