import { utimesSync } from 'node:fs'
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
