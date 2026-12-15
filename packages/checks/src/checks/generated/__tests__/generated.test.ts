import { expect, it } from 'vitest'

import { FRONTEND, summary } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { generated } from '../generated.ts'

const BACKEND = { kind: 'backend', runtime: 'node', database: true }
const copies = (command: string) => ({ ...FRONTEND, generators: [{ command, paths: ['generated'] }] })

it('allows a new migration but no change to a merged one', () => {
	const { project, git, write } = createRepository(BACKEND, { 'drizzle/0000_a.sql': 'select 1;' })
	git('switch', '-qc', 'feat/x')
	write('drizzle/0001_b.sql', 'select 2;')
	expect(summary(generated(project))).toEqual(['passed'])
	write('drizzle/0000_a.sql', 'select 3;')
	expect(summary(generated(project))).toEqual(['generated/migration-changed drizzle/0000_a.sql:1'])
})

it('finds a file that was edited by hand', () => {
	const config = copies('cp source.txt generated/out.txt')
	const { project, write } = createRepository(config, { 'source.txt': 'a', 'generated/out.txt': 'a' })
	expect(summary(generated(project))).toEqual(['passed'])
	write('generated/out.txt', 'edited')
	expect(summary(generated(project))).toEqual(['generated/out-of-date generated/out.txt:1'])
})

it.each([
	['exit 3', 'Fix the command or its input.'],
	[`printf 'Error: broken\\n    at run (a.js:1:2)\\n' >&2`, 'Fix the command or its input.'],
	[`echo 'Error: Interactive prompts require a TTY terminal' >&2`, 'A person has to answer it: run "yarn exec'],
])('fails when a generator fails, whatever it says itself: %s', (command, fix) => {
	const { project } = createRepository(copies(command), {})
	expect(generated(project)).toMatchObject({
		findings: [{ rule: 'generated/generator-failed', fix: expect.stringContaining(fix) }],
	})
})

it('never says that migrations are fine when it could not compare them', () => {
	const { project, git, write, commit } = createRepository(BACKEND, { 'drizzle/0000_a.sql': 'select 1;' })
	write('drizzle/0000_a.sql', 'select 3;')
	commit()
	git('branch', '-m', 'main', 'trunk')
	expect(generated(project)).toMatchObject({ status: 'skipped', cause: 'nothingToCompareWith' })
})

it('does not take a warning of git for a changed migration', () => {
	const { project, git, write } = createRepository(BACKEND, { 'drizzle/0000_a.sql': 'select 1;\n' })
	git('config', 'core.autocrlf', 'input')
	write('drizzle/0000_a.sql', 'select 1;\r\n')
	expect(summary(generated(project))).toEqual(['passed'])
})
