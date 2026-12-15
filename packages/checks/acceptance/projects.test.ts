import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, expect, it } from 'vitest'

import { addExample, commit, failures, generate, removeGenerated, run } from './support/generate.ts'

afterEach(removeGenerated)

it.each([
	['backend', ['--runtime', 'node']],
	['backend', ['--runtime', 'workers']],
	['frontend', []],
] as const)('a new %s with %j and one domain passes everything', (kind, options) => {
	const root = generate(kind, options)
	run(root, 'yarn', ['archkit', 'new-domain', 'orderItem'])
	commit(root, 'feat: add order items')
	expect(failures(root, 'full')).toEqual([])
})

it('a new monorepo with a domain on both sides passes everything', () => {
	const root = generate('monorepo')
	for (const app of ['apps/api', 'apps/web']) run(path.join(root, app), 'yarn', ['archkit', 'new-domain', 'user'])
	commit(root, 'feat: add users')
	expect(failures(root, 'full')).toEqual([])
})

it.each(['backend', 'frontend'] as const)('the %s example passes everything', kind => {
	const root = generate(kind)
	addExample(root, kind)
	expect(failures(root, 'full')).toEqual([])
})

it('notices that a column was renamed without a migration', () => {
	const root = generate('backend')
	addExample(root, 'backend')
	const table = path.join(root, 'src/domains/user/models/userTable.ts')
	writeFileSync(
		table,
		readFileSync(table, 'utf8').replace('disabledReason: text(', "disabledReason: text('reason_off',"),
	)
	expect(failures(root, 'full')).toContain('generated/generator-failed archkit.json')
})
