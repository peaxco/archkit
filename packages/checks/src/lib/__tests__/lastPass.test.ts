import { mkdirSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { createProject, FRONTEND } from '../../testing/createProject.ts'
import { createRepository } from '../../testing/createRepository.ts'
import { fingerprint, passedAsIs, rememberPass } from '../lastPass.ts'

const FILE = 'src/domains/user/utils/name.ts'
/** As in every project: the pass is kept in node_modules. */
const IGNORED = { '.gitignore': 'node_modules\n' }

it('knows the project passed until a file is changed, added or committed', () => {
	const { project, write, commit } = createRepository(FRONTEND, { [FILE]: 'export const name = 1\n', ...IGNORED })
	const { root } = project
	write(FILE, 'export const name = 2\n')
	rememberPass(root, fingerprint(root), true)
	expect(passedAsIs(root)).toBe(true)
	utimesSync(path.join(root, FILE), 1, 1)
	expect(passedAsIs(root)).toBe(false)
	rememberPass(root, fingerprint(root), true)
	write('new.ts', '')
	expect(passedAsIs(root)).toBe(false)
	rememberPass(root, fingerprint(root), true)
	commit()
	expect(passedAsIs(root)).toBe(false)
})

it('forgets a pass when the checks fail, or when a file changed while they ran', () => {
	const { project, write } = createRepository(FRONTEND, IGNORED)
	const { root } = project
	rememberPass(root, fingerprint(root), true)
	rememberPass(root, fingerprint(root), false)
	expect(passedAsIs(root)).toBe(false)
	const before = fingerprint(root)
	write('new.ts', '')
	rememberPass(root, before, true)
	expect(passedAsIs(root)).toBe(false)
})

it('never knows outside git', () => {
	const { root } = createProject(FRONTEND, {})
	rememberPass(root, fingerprint(root), true)
	expect(passedAsIs(root)).toBe(false)
})

it.each([
	['the project', '.'],
	['an app of a monorepo', 'apps/api'],
])('notices when an install brings %s other rules, which git does not see', (_, app) => {
	const loads = JSON.stringify({ ...FRONTEND, rulesFrom: ['@acme/server'] })
	const files = app === '.' ? {} : { [`${app}/archkit.json`]: loads }
	const config = app === '.' ? { ...FRONTEND, rulesFrom: ['@acme/server'] } : { kind: 'monorepo' }
	const { root } = createRepository(config, { ...files, ...IGNORED }).project
	const install = (file: string, text: string) => {
		mkdirSync(path.join(root, 'node_modules/@acme/server'), { recursive: true })
		writeFileSync(path.join(root, 'node_modules/@acme/server', file), text)
		const passed = passedAsIs(root)
		rememberPass(root, fingerprint(root), true)
		return passed
	}
	rememberPass(root, fingerprint(root), true)
	expect(install('package.json', '{ "version": "1.0.0" }')).toBe(false)
	expect(install('archkit.rules.json', '{ "version": 1 }')).toBe(false)
	expect(install('package.json', '{ "version": "1.0.1" }')).toBe(false)
	expect(install('README.md', 'Other words')).toBe(true)
})
