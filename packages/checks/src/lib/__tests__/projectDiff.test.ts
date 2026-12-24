import { mkdirSync, renameSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { createRepository } from '../../testing/createRepository.ts'
import { projectDiff } from '../projectDiff.ts'
import { outputOf } from '../run.ts'

const OLD = 'export const one = 1\nexport const two = 2\nexport const three = 3\n'

/** Two packages, on a branch. The diff is that of packages/new. */
function twoPackages() {
	const { project, ...repository } = createRepository(
		{ kind: 'monorepo' },
		{ 'packages/old/numbers.ts': OLD, 'packages/new/index.ts': 'export {}\n', 'packages/new/größe.ts': OLD },
	)
	const base = outputOf(project.root, 'git', ['rev-parse', 'main']) ?? ''
	repository.git('switch', '-qc', 'feat/x')
	const at = (file: string) => path.join(project.root, 'packages', file)
	const added = () =>
		(projectDiff(at('new'), base) ?? expect.unreachable('git gave no diff'))
			.split('\n')
			.filter(line => line.startsWith('+'))
	return { ...repository, added, at }
}

it('shows only the new lines of a file that came from another package, before a commit and after it', () => {
	const { added, at, commit, write } = twoPackages()
	mkdirSync(at('new/src'))
	renameSync(at('old/numbers.ts'), at('new/src/numbers.ts'))
	expect(added()).toEqual([])
	write('packages/new/src/numbers.ts', `${OLD}export const four = 4\n`)
	const changed = ['+++ b/packages/new/src/numbers.ts', '+export const four = 4']
	expect(added()).toEqual(changed)
	commit()
	expect(added()).toEqual(changed)
})

it('leaves out what changed elsewhere in the repository', () => {
	const { added, write } = twoPackages()
	write('packages/old/numbers.ts', 'export {}\n')
	write('archkit.json', '{ "kind": "monorepo" }')
	expect(added()).toEqual([])
})

it('names files the same whatever the git config of a person says', () => {
	const { added, git, write } = twoPackages()
	git('config', 'diff.noprefix', 'true')
	git('config', 'diff.relative', 'true')
	git('config', 'diff.renames', 'false')
	write('packages/new/größe.ts', 'export {}\n')
	expect(added()).toEqual(['+++ b/packages/new/größe.ts', '+export {}'])
})

it('gives null for a commit that git does not have', () => {
	const { project } = createRepository({ kind: 'monorepo' }, {})
	expect(projectDiff(project.root, 'gone')).toBeNull()
})
