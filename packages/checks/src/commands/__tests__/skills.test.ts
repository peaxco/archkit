import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { listFiles } from '../../lib/project.ts'
import { createFolder } from '../../testing/createProject.ts'
import { copiedSkillsVersion, copySkills, describeSkills } from '../skills.ts'

const project = (files: Record<string, string>) => createFolder({ ...files })
const copy = (root: string, check = false) => copySkills(root, { check })

it.each([
	[{ 'archkit.json': '{"kind":"backend","runtime":"node","database":false}' }, ['archkit-hono-architecture']],
	[{ 'archkit.json': '{"kind":"frontend"}' }, ['archkit-react-architecture']],
	[{ 'archkit.json': '{"kind":"waku","runtime":"cloudflare","database":false}' }, ['archkit-waku-architecture']],
	[{ 'archkit.json': '{"kind":"library","runsIn":"anywhere"}' }, []],
	[
		{
			'archkit.json': '{"kind":"monorepo"}',
			'apps/api/archkit.json': '{"kind":"backend","runtime":"node","database":true}',
			'apps/web/archkit.json': '{"kind":"frontend"}',
		},
		['archkit-hono-architecture', 'archkit-react-architecture'],
	],
])('copies the architecture skill of each app, and the reviewers', (files, architecture) => {
	expect(copy(project(files))).toMatchObject({
		status: 'copied',
		skills: [...architecture, 'archkit-test-reviewer', 'archkit-code-review'],
	})
})

it('leaves no link to the plugin, and none to examples or rules outside the copies', () => {
	const root = project({ 'archkit.json': '{"kind":"frontend"}' })
	copy(root)
	const texts = listFiles(path.join(root, '.claude'))
		.filter(file => file.endsWith('.md'))
		.map(file => readFileSync(path.join(root, '.claude', file), 'utf8'))
	expect(texts.length).toBeGreaterThan(5)
	for (const text of texts) {
		expect(text).not.toContain('CLAUDE_PLUGIN_ROOT')
		expect(text).not.toMatch(/`(examples|rules|skills)\//)
	}
	expect(existsSync(path.join(root, '.claude/archkit/rules/tests.md'))).toBe(true)
	expect(copiedSkillsVersion(root)).toMatch(/^\d+\.\d+\.\d+$/)
	expect(texts.join()).toContain(`https://github.com/peaxco/archkit/tree/v${copiedSkillsVersion(root)}/examples/`)
})

it('replaces copies of another version, removes files they no longer have, and keeps other skills', () => {
	const root = project({
		'archkit.json': '{"kind":"frontend"}',
		'.claude/skills/archkit-code-review/old.md': 'gone',
		'.claude/skills/my-own/SKILL.md': 'mine',
	})
	copy(root)
	expect(existsSync(path.join(root, '.claude/skills/archkit-code-review/old.md'))).toBe(false)
	expect(existsSync(path.join(root, '.claude/skills/my-own/SKILL.md'))).toBe(true)
})

it('says under --check which copies differ, and exits with 1', () => {
	const root = project({ 'archkit.json': '{"kind":"frontend"}' })
	copy(root)
	expect(describeSkills(copy(root, true), { check: true })).toMatchObject({ exitCode: 0 })
	mkdirSync(path.join(root, '.claude/archkit'), { recursive: true })
	writeFileSync(path.join(root, '.claude/archkit/VERSION'), '0.0.1\n')
	expect(describeSkills(copy(root, true), { check: true })).toEqual({
		text: expect.stringContaining('.claude/archkit/VERSION'),
		exitCode: 1,
	})
	expect(readFileSync(path.join(root, '.claude/archkit/VERSION'), 'utf8')).toBe('0.0.1\n')
})

it('leads the reviewer of a library to the rules for libraries', () => {
	const root = project({ 'archkit.json': '{"kind":"library","runsIn":"anywhere"}' })
	copy(root)
	const review = readFileSync(path.join(root, '.claude/skills/archkit-code-review/SKILL.md'), 'utf8')
	expect(review).toContain('.claude/archkit/rules/libraries.md')
	expect(existsSync(path.join(root, '.claude/archkit/rules/libraries.md'))).toBe(true)
})

it('refuses a project without an app', () => {
	expect(copy(project({ 'archkit.json': '{"kind":"contracts"}' }))).toMatchObject({ status: 'refused' })
})
