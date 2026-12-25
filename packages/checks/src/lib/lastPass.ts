import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { loadConfig } from './config.ts'
import { ownVersionNumber } from './ownFiles.ts'
import { loadProject } from './project.ts'
import { rulePackageTexts } from './rulePackages.ts'
import { outputOf, run } from './run.ts'
import { checkedWorkspaces } from './workspace.ts'

/** Inside node_modules, so git ignores it and a fresh install forgets it. */
const FILE = 'node_modules/.cache/archkit/fast-pass'

/**
 * What the fast checks depend on: the commit, every file that isn't committed with the time it was written, the version of
 * archkit, and the rules that installed packages bring along. Null outside git, where nobody can tell what changed.
 */
export function fingerprint(root: string): string | null {
	const head = outputOf(root, 'git', ['rev-parse', 'HEAD'])
	const top = outputOf(root, 'git', ['rev-parse', '--show-toplevel'])
	// Not trimmed: each entry starts with two letters for its state, and the first may be a space.
	const status = run(root, 'git', ['status', '--porcelain', '--untracked-files=all', '--no-renames', '-z'])
	if (head === null || top === null || status.status !== 'finished' || status.exitCode !== 0) {
		return null
	}
	const files = status.stdout
		.split('\0')
		.filter(entry => entry !== '')
		.map(entry => `${entry} ${statSync(path.join(top, entry.slice(3)), { throwIfNoEntry: false })?.mtimeMs}`)
	return [`archkit ${ownVersionNumber()}`, head, ...files, ...packageRuleTexts(root)].join('\n')
}

/** Of the project, and in a monorepo of each workspace. */
function packageRuleTexts(root: string): string[] {
	const project = loadProject(root)
	const folders = [root, ...checkedWorkspaces(project).map(folder => path.join(root, folder))]
	return folders.flatMap(folder => rulePackageTexts(folder, loadConfig(folder)))
}

/** Whether the fast checks passed with the project just as it is now. */
export function passedAsIs(root: string): boolean {
	const now = fingerprint(root)
	try {
		return now !== null && readFileSync(path.join(root, FILE), 'utf8') === now
	} catch {
		return false
	}
}

/**
 * Remembers that the fast checks passed with the project as it was when they started, or forgets an earlier pass. A file
 * written while they ran makes the two differ, so that run proves nothing.
 */
export function rememberPass(root: string, before: string | null, passed: boolean): void {
	const file = path.join(root, FILE)
	const now = passed && before !== null && fingerprint(root) === before ? before : null
	if (now === null) {
		rmSync(file, { force: true })
		return
	}
	mkdirSync(path.dirname(file), { recursive: true })
	writeFileSync(file, now)
}
