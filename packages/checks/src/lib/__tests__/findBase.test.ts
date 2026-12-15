import { afterEach, expect, it, vi } from 'vitest'

import { createFolder, FRONTEND } from '../../testing/createProject.ts'
import { createRepository } from '../../testing/createRepository.ts'
import { findBase } from '../git.ts'
import { run } from '../run.ts'

afterEach(() => {
	vi.unstubAllEnvs()
})

const commitOf = (root: string, name: string) => {
	const result = run(root, 'git', ['rev-parse', name])
	return { status: 'found', commit: result.status === 'finished' ? result.stdout.trim() : '' }
}

it('is where a branch left main', () => {
	const { project, git, write, commit } = createRepository(FRONTEND, {})
	git('switch', '-qc', 'feat/x')
	write('a.txt', 'a')
	commit()
	expect(findBase(project.root)).toEqual(commitOf(project.root, 'main'))
})

it('is the last commit for work that is not committed yet', () => {
	const { project, write } = createRepository(FRONTEND, {})
	write('a.txt', 'a')
	expect(findBase(project.root)).toEqual(commitOf(project.root, 'HEAD'))
})

it('is the commit before when main itself is checked', () => {
	const { project, write, commit } = createRepository(FRONTEND, {})
	expect(findBase(project.root).status).toBe('none')
	write('a.txt', 'a')
	commit()
	expect(findBase(project.root)).toEqual(commitOf(project.root, 'HEAD~1'))
})

it('covers every commit of a push when CI says where it started', () => {
	const { project, write, commit } = createRepository(FRONTEND, {})
	const before = commitOf(project.root, 'HEAD')
	for (const file of ['a.txt', 'b.txt']) {
		write(file, file)
		commit()
	}
	vi.stubEnv('ARCHKIT_BASE', before.commit)
	expect(findBase(project.root)).toEqual(before)
})

it.each(['', '0000000000000000000000000000000000000000'])('ignores ARCHKIT_BASE when it is "%s"', value => {
	const { project, git, write, commit } = createRepository(FRONTEND, {})
	git('switch', '-qc', 'feat/x')
	write('a.txt', 'a')
	commit()
	vi.stubEnv('ARCHKIT_BASE', value)
	expect(findBase(project.root)).toEqual(commitOf(project.root, 'main'))
})

it('does not take a missing main branch, commit or history for a first commit', () => {
	const { project, git, write, commit } = createRepository(FRONTEND, {})
	write('a.txt', 'a')
	commit()
	const shallow = createFolder({})
	run(shallow, 'git', ['clone', '-q', '--depth=1', `file://${project.root}`, '.'])
	expect(findBase(shallow)).toMatchObject({ cause: 'nothingToCompareWith' })
	vi.stubEnv('ARCHKIT_BASE', 'gone')
	expect(findBase(project.root)).toMatchObject({ cause: 'nothingToCompareWith' })
	vi.unstubAllEnvs()
	git('branch', '-m', 'main', 'trunk')
	expect(findBase(project.root)).toMatchObject({ cause: 'nothingToCompareWith' })
})
