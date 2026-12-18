import { outputOf } from './run.ts'
import type { SkipCause } from './findings.ts'

type NoBase = { readonly status: 'none'; readonly cause: SkipCause; readonly reason: string }
type Base = { readonly status: 'found'; readonly commit: string } | NoBase

const BRANCHES = ['origin/HEAD', 'origin/main', 'origin/master', 'main', 'master']
/** What GitHub gives as the commit before a push that created the branch. */
const NO_COMMIT = /^0*$/

/**
 * Where this branch left the main branch. Without commits of its own, uncommitted work is compared with HEAD. With
 * neither, such as on the main branch, the last commit is checked: comparing it with itself would prove nothing.
 * CI sets ARCHKIT_BASE for a push to the main branch, which can hold more than one commit.
 */
export function findBase(root: string): Base {
	const head = revision(root, 'HEAD')
	if (head === null) {
		return { status: 'none', cause: 'notApplicable', reason: 'There are no commits yet' }
	}
	const named = process.env['ARCHKIT_BASE'] ?? ''
	for (const branch of NO_COMMIT.test(named) ? BRANCHES : [named]) {
		const commit = outputOf(root, 'git', ['merge-base', 'HEAD', branch])
		if (commit === null) {
			continue
		}
		const isCompared = commit !== head || hasUncommittedWork(root)
		return isCompared ? { status: 'found', commit } : previousCommit(root)
	}
	return notFound(NO_COMMIT.test(named) ? 'a main branch' : `ARCHKIT_BASE (${named})`)
}

export function hasUncommittedWork(root: string): boolean {
	return (outputOf(root, 'git', ['status', '--porcelain']) ?? '') !== ''
}

function previousCommit(root: string): Base {
	const commit = revision(root, 'HEAD~1')
	if (commit !== null) {
		return { status: 'found', commit }
	}
	// A clone without its history looks like a first commit.
	const isShallow = outputOf(root, 'git', ['rev-parse', '--is-shallow-repository']) === 'true'
	return isShallow
		? notFound('the commit before this one')
		: { status: 'none', cause: 'notApplicable', reason: 'This is the first commit' }
}

function notFound(what: string): NoBase {
	const reason = `git can't find ${what} to compare with. Fetch the whole history, or set ARCHKIT_BASE to a commit.`
	return { status: 'none', cause: 'nothingToCompareWith', reason }
}

/** Whether a commit has this file, relative to the folder. */
export function hasFileAt(root: string, commit: string, file: string): boolean {
	return outputOf(root, 'git', ['cat-file', '-e', `${commit}:./${file}`]) !== null
}

function revision(root: string, name: string): string | null {
	return outputOf(root, 'git', ['rev-parse', '--verify', '--quiet', name])
}
