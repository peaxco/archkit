import { expect, it } from 'vitest'

import { FRONTEND } from '../../testing/createProject.ts'
import { createTypedProject } from '../../testing/createTypedProject.ts'
import { sharedWork } from '../sharedWork.ts'
import { withTypes } from '../types.ts'

const FILE = 'src/domains/user/utils/name.ts'

it('asks one compiler per folder while types are shared, and reads each file once', () => {
	const { root } = createTypedProject(FRONTEND, { [FILE]: 'export const name = 1\n' })
	const [first, second] = sharedWork(() => [withTypes(root, types => types), withTypes(root, types => types)])
	expect(first).not.toBeNull()
	expect(first).toBe(second)
	const read = sharedWork(() => withTypes(root, types => [types?.read(FILE), types?.read(FILE)]))
	expect(read[0]).toBe(read[1])
})
