import type { CheckResult } from '../../lib/findings.ts'
import { skipped } from '../../lib/findings.ts'
import { findBase } from '../../lib/git.ts'
import type { Project } from '../../lib/project.ts'
import { outputOf } from '../../lib/run.ts'

import { parseSquawk } from './parsers.ts'
import { runCommand } from './runTool.ts'

const CHECK = 'unsafeMigrations'

/**
 * Drizzle runs all new migrations once, in one transaction, so a statement never needs to be safe to repeat.
 * Timeouts belong to the database role that runs migrations, not to each generated file.
 */
const EXCLUDED = ['prefer-robust-stmts', 'require-lock-timeout', 'require-statement-timeout']

/** Looks only at new migrations: the ones on the main branch can't change any more. */
export function unsafeMigrations(project: Project): CheckResult {
	const { root, config, files } = project
	if (config.kind !== 'backend') {
		return skipped(CHECK, 'notApplicable', 'Backend only')
	}
	const merged = mergedFiles(root, config.migrations)
	const fresh = files.filter(
		file => file.startsWith(`${config.migrations}/`) && file.endsWith('.sql') && !merged.has(file),
	)
	if (fresh.length === 0) return skipped(CHECK, 'notApplicable', 'No new migrations')
	const args = ['--reporter=gcc', '--assume-in-transaction', `--exclude=${EXCLUDED.join()}`, ...fresh]
	return runCommand(CHECK, root, 'squawk', args, {
		parse: parseSquawk,
		emptyRun: null,
		install: 'yarn add -D squawk-cli',
	})
}

function mergedFiles(root: string, migrations: string): ReadonlySet<string> {
	const base = findBase(root)
	if (base.status === 'none') return new Set()
	const listed = outputOf(root, 'git', ['ls-tree', '-r', '--name-only', base.commit, '--', migrations])
	return new Set(listed?.split('\n'))
}
