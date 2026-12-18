import { expect, it, vi } from 'vitest'

import { createTestServices } from '@/testing/createTestServices.ts'

import { findUser } from '../../models/findUser.ts'
import { getUser } from '../getUser.ts'

vi.mock('../../models/findUser.ts', () => ({ findUser: vi.fn() }))

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const CALLER = { kind: 'user', userId: ID } as const

it('gets a user without errors', async () => {
	vi.mocked(findUser).mockResolvedValue({ id: ID, email: 'ada@example.com', status: 'active' })
	await getUser(CALLER, await createTestServices(), ID)
})

it('returns the user from the database', async () => {
	vi.mocked(findUser).mockResolvedValue({ id: ID, email: 'ada@example.com', status: 'active' })
	expect(await getUser(CALLER, await createTestServices(), ID)).toEqual({
		id: ID,
		email: 'ada@example.com',
		status: 'active',
	})
})
