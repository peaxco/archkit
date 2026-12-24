import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { BROKEN_BACKEND } from './support/backendCases.ts'
import { BROKEN_FRONTEND } from './support/frontendCases.ts'
import { exampleProject, failures, removeGenerated, run } from './support/generate.ts'
import { BROKEN_LIBRARY } from './support/libraryCases.ts'
import type { BrokenCase } from './support/brokenCase.ts'

describe.each([
	['backend', BROKEN_BACKEND],
	['frontend', BROKEN_FRONTEND],
	['library', BROKEN_LIBRARY],
] as const)('%s', (kind, cases) => {
	let root = ''

	beforeAll(() => {
		root = exampleProject(kind)
	})

	afterAll(removeGenerated)

	it.each<BrokenCase>(cases)('catches: $name', ({ files, expected }) => {
		for (const [file, code] of Object.entries(files)) {
			mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
			writeFileSync(path.join(root, file), code)
		}
		const rules = new Set(failures(root, 'fast').map(line => line.split(' ')[0]))
		for (const file of Object.keys(files)) {
			rmSync(path.join(root, file))
		}
		run(root, 'git', ['checkout', '-q', '.'])
		expect([...rules].sort()).toEqual([...expected].sort())
	})
})
