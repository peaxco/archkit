import { expect, it } from 'vitest'

import { createTestServices } from '#src/testing/createTestServices.ts'
import type { Actor } from '#src/types/actor.ts'
import { endSessions, listSessions, startSession } from '../index.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const STRANGER: Actor = { kind: 'user', userId: 'somebody-else' }

it.each([
	['start', startSession],
	['list', listSessions],
	['end', endSessions],
])('does not let a stranger %s sessions of a user', async (_name, action) => {
	const services = await createTestServices()
	await expect(action(STRANGER, services, ID)).rejects.toMatchObject({ code: 'FORBIDDEN' })
})
