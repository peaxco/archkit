import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { run } from './run.ts'

/**
 * Gives a copy of the project as it would be if all its uncommitted work were committed now, new files included. The copy
 * is a repository of its own in a temporary folder that only reads the project's objects, so the project's index, commits
 * and files stay as they are. It has no installed packages and nothing that git ignores.
 *
 * null when git can't make the copy, such as in a clone that leaves out old files.
 */
export function withSnapshot<T>(root: string, use: (folder: string) => T): T | null {
	const copy = mkdtempSync(path.join(tmpdir(), 'archkit-snapshot-'))
	try {
		return fillSnapshot(root, copy)
			? use(path.join(copy, gitOutput(root, ['rev-parse', '--show-prefix']) ?? ''))
			: null
	} finally {
		rmSync(copy, { recursive: true, force: true })
	}
}

function fillSnapshot(root: string, copy: string): boolean {
	const places = gitOutput(root, [
		'rev-parse',
		'--path-format=absolute',
		'--git-path',
		'index',
		'--git-path',
		'objects',
	])
	const [index = '', objects = ''] = places?.split('\n') ?? []
	const head = gitOutput(root, ['rev-parse', '--verify', 'HEAD'])
	const format = gitOutput(root, ['rev-parse', '--show-object-format'])
	if (head === null || format === null || !existsSync(index)) {
		return false
	}
	// Without a template, so that no hook of the person's own runs in the copy.
	if (gitOutput(root, ['init', '-q', '--template=', `--object-format=${format}`, copy]) === null) {
		return false
	}
	const ownObjects = path.join(copy, '.git/objects')
	mkdirSync(path.join(ownObjects, 'info'), { recursive: true })
	writeFileSync(path.join(ownObjects, 'info/alternates'), `${objects}\n`)
	// The project's index knows the tracked files that git would otherwise ignore, and which files need no new reading.
	const ownIndex = path.join(copy, '.git/index')
	copyFileSync(index, ownIndex)
	// git reads a file again when it changed in the second the index was written. A newer date would hide such a change.
	const written = Math.floor(statSync(index).mtimeMs / 1000)
	utimesSync(ownIndex, written, written)
	const intoCopy = { GIT_INDEX_FILE: ownIndex, GIT_OBJECT_DIRECTORY: ownObjects }
	if (gitOutput(root, ['add', '--all', ':/'], intoCopy) === null) {
		return false
	}
	// Started in the project, not in the copy: run looks for git around that folder first.
	const inCopy = ['-C', copy]
	const tree = gitOutput(root, ['write-tree'], intoCopy)
	const commit =
		tree === null
			? null
			: gitOutput(root, [...inCopy, ...AUTHOR, 'commit-tree', tree, '-p', head, '-m', 'snapshot'])
	return commit !== null && gitOutput(root, [...inCopy, 'reset', '-q', '--hard', commit]) !== null
}

const AUTHOR = ['-c', 'user.name=archkit', '-c', 'user.email=archkit@localhost'] as const

function gitOutput(folder: string, args: readonly string[], env: Readonly<Record<string, string>> = {}): string | null {
	// A commit hook sets GIT_INDEX_FILE, which the copy must not take for its own. No check reads the files in Git LFS.
	const result = run(folder, 'git', args, { GIT_INDEX_FILE: undefined, GIT_LFS_SKIP_SMUDGE: '1', ...env })
	return result.status === 'finished' && result.exitCode === 0 ? result.stdout.trim() : null
}
