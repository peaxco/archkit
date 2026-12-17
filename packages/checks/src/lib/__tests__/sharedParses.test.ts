import { expect, it } from 'vitest'

import { createProject, FRONTEND } from '../../testing/createProject.ts'
import { parseFile } from '../ast.ts'
import { sharedWork } from '../sharedWork.ts'

const FILE = 'src/domains/user/utils/name.ts'

it('parses a file once while parses are shared, and again outside', () => {
	const root = createProject(FRONTEND, { [FILE]: 'export const name = 1\n' }).root
	const shared = sharedWork(() => [parseFile(root, FILE), parseFile(root, FILE)])
	expect(shared[0]).toBe(shared[1])
	expect(parseFile(root, FILE)).not.toBe(parseFile(root, FILE))
})
