import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, expect, it } from 'vitest'

import { addDomain, commit, exampleProject, failures, generate, removeGenerated, run } from './support/generate.ts'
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

it("brings a project that drifted from archkit's configs back with sync", () => {
	const root = generate('--monorepo --backend --frontend')
	const biome = path.join(root, 'biome.json')
	writeFileSync(biome, readFileSync(biome, 'utf8').replace('"noEnum": "error"', '"noEnum": "off"'))
	writeFileSync(path.join(root, 'commitlint.config.mjs'), 'export default {}\n')
	const tsconfig = path.join(root, 'apps/api/tsconfig.json')
	writeFileSync(tsconfig, readFileSync(tsconfig, 'utf8').replace('"strict": true', '"strict": false'))
	expect(failures(root, 'fast')).toEqual(
		expect.arrayContaining(['setup/biome biome.json', 'setup/copy-differs commitlint.config.mjs']),
	)
	run(root, 'yarn', ['archkit', 'sync'])
	expect(failures(root, 'fast')).toEqual([])
})
