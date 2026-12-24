import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'

import { afterEach, expect, it, vi } from 'vitest'

import { createFolder, FRONTEND } from '../../testing/createProject.ts'
import { createRepository } from '../../testing/createRepository.ts'
import { outputOf } from '../run.ts'
import { withSnapshot } from '../snapshot.ts'

afterEach(() => {
	vi.unstubAllEnvs()
})

const filesIn = (folder: string) => readdirSync(folder, { recursive: true }).map(String).sort()

it('has the work that is not committed yet as a commit, without what git ignores', () => {
	const { project, git, write } = createRepository(FRONTEND, {
		'.gitignore': 'ignored.txt\nkept.txt\n',
		'changed.txt': 'old',
		'deleted.txt': 'old',
	})
	const { root } = project
	write('kept.txt', 'tracked, though ignored')
	git('add', '-f', 'kept.txt')
	write('changed.txt', 'new')
	write('untracked.txt', 'new')
	write('ignored.txt', 'new')
	rmSync(path.join(root, 'deleted.txt'))
	const seen = withSnapshot(root, folder => ({
		files: readdirSync(folder).sort(),
		changed: readFileSync(path.join(folder, 'changed.txt'), 'utf8'),
		status: outputOf(folder, 'git', ['status', '--porcelain']),
		parent: outputOf(folder, 'git', ['rev-parse', 'HEAD~1']),
	}))
	expect(seen).toEqual({
		files: ['.git', '.gitignore', 'archkit.json', 'changed.txt', 'kept.txt', 'untracked.txt'],
		changed: 'new',
		status: '',
		parent: outputOf(root, 'git', ['rev-parse', 'HEAD']),
	})
})

it('leaves the project as it was, and removes the copy', () => {
	const { project, git, write } = createRepository(FRONTEND, { 'a.txt': 'a' })
	const { root } = project
	write('staged.txt', 'staged')
	git('add', 'staged.txt')
	write('untracked.txt', 'untracked')
	const state = () => ({ files: filesIn(root), index: readFileSync(path.join(root, '.git/index'), 'hex') })
	const before = state()
	const copy = withSnapshot(root, folder => folder) ?? expect.unreachable('git made no copy')
	expect(state()).toEqual(before)
	expect(existsSync(copy)).toBe(false)
})

it('copies a worktree, and takes no notice of the index that a commit hook names', () => {
	const { project, git } = createRepository(FRONTEND, { 'a.txt': 'a' })
	const worktree = path.join(createFolder({}), 'worktree')
	git('worktree', 'add', '-q', worktree, '-b', 'feat/x')
	rmSync(path.join(worktree, 'a.txt'))
	vi.stubEnv('GIT_INDEX_FILE', path.join(project.root, '.git/index'))
	expect(withSnapshot(worktree, folder => readdirSync(folder).sort())).toEqual(['.git', 'archkit.json'])
})

it('uses the git of the system, not one that lies around the temporary folder', () => {
	const { project, write } = createRepository(FRONTEND, { 'a.txt': 'a' })
	write('a.txt', 'b')
	const shared = createFolder({ 'node_modules/.bin/git': '#!/bin/sh\ntouch "$(dirname "$0")/ran"' })
	chmodSync(path.join(shared, 'node_modules/.bin/git'), 0o755)
	mkdirSync(path.join(shared, 'tmp'))
	vi.stubEnv('TMPDIR', path.join(shared, 'tmp'))
	expect(withSnapshot(project.root, folder => readFileSync(path.join(folder, 'a.txt'), 'utf8'))).toBe('b')
	expect(existsSync(path.join(shared, 'node_modules/.bin/ran'))).toBe(false)
})

it('is null where git has nothing to copy', () => {
	expect(withSnapshot(createFolder({}), () => 'used')).toBeNull()
})
