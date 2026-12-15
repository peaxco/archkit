import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, expect, it } from 'vitest'

import { addDomain, commit, exampleProject, failures, generate, removeGenerated } from './support/generate.ts'
import type { DomainKind } from './support/generate.ts'

afterEach(removeGenerated)

it.each<[string, DomainKind]>([
	['--backend --database', 'backend-database'],
	['--backend --runtime cloudflare --database', 'backend-database'],
	['--backend --runtime vercel', 'backend'],
	['--backend --runtime vercel --database', 'backend-database'],
	['--frontend', 'frontend'],
])('init %s with one domain passes everything', (flags, domain) => {
	const root = generate(flags)
	addDomain(root, domain)
	commit(root, 'feat(order): add order items')
	expect(failures(root, 'full')).toEqual([])
})

it.each<[string, readonly (readonly [string, DomainKind])[]]>([
	[
		'--monorepo --backend --frontend --database',
		[
			['apps/api', 'backend-database'],
			['apps/web', 'frontend'],
		],
	],
	['--monorepo --backend --runtime vercel', [['apps/api', 'backend']]],
])('init %s with a domain in each app passes everything', (flags, apps) => {
	const root = generate(flags)
	for (const [app, domain] of apps) {
		addDomain(path.join(root, app), domain)
	}
	commit(root, 'feat(order): add order items')
	expect(failures(root, 'full')).toEqual([])
})

it.each(['backend', 'frontend'] as const)('the %s example passes everything', kind => {
	expect(failures(exampleProject(kind), 'full')).toEqual([])
})

it('notices that a column was renamed without a migration', () => {
	const root = exampleProject('backend')
	const table = path.join(root, 'src/domains/user/models/userTable.ts')
	writeFileSync(
		table,
		readFileSync(table, 'utf8').replace('disabledReason: text(', "disabledReason: text('reason_off',"),
	)
	expect(failures(root, 'full')).toContain('generated/generator-failed archkit.json')
})
