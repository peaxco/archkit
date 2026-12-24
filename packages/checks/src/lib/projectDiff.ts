import { hasUncommittedWork } from './git.ts'
import { outputOf, run } from './run.ts'
import { withSnapshot } from './snapshot.ts'

/** Whatever a person's own git config says. Names stay as they are, or fallow would not know the file. */
const PLAIN = ['--no-ext-diff', '--no-textconv', '--no-relative', '--src-prefix=a/', '--dst-prefix=b/'] as const

/**
 * What changed in this project since a commit, uncommitted work included, with paths from the top of the repository.
 * git compares the whole repository, so a file that moved here from another package shows only the lines that are new. So
 * does one that git doesn't know yet.
 *
 * null when git can't tell. The commit is a hash: a branch can have another commit in the copy with the uncommitted work.
 */
export function projectDiff(root: string, commit: string): string | null {
	const prefix = outputOf(root, 'git', ['rev-parse', '--show-prefix'])
	const changes = hasUncommittedWork(root)
		? withSnapshot(root, copy => changesIn(root, copy, commit))
		: changesIn(root, root, commit)
	return prefix === null || changes === null
		? null
		: changes
				.split(/^(?=diff --git )/m)
				.filter(change => newName(change)?.startsWith(prefix))
				.join('')
}

/** Started in the project, not in the copy: run looks for git around that folder first. */
function changesIn(root: string, folder: string, commit: string): string | null {
	const args = ['-C', folder, '-c', 'core.quotePath=false', 'diff', '--find-renames', ...PLAIN, commit, 'HEAD']
	const result = run(root, 'git', args)
	return result.status === 'finished' && result.exitCode === 0 ? result.stdout : null
}

/** Undefined for a file that is gone, or that only moved. */
function newName(change: string): string | undefined {
	const [header = ''] = change.split('\n@@ ')
	return /^\+\+\+ b\/(.*)$/m.exec(header)?.[1]
}
