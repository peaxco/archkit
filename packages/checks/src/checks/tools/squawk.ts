import { hasDatabase, hasServer, MIGRATIONS } from '../../lib/config.ts'
import { skipped } from '../../lib/findings.ts'
import { findBase } from '../../lib/git.ts'
import { outputOf } from '../../lib/run.ts'
import type { CheckResult } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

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
	if (!hasServer(config.kind)) {
		return skipped(CHECK, 'notApplicable', 'Only for an app with a server')
	}
	if (!hasDatabase(config)) {
		return skipped(CHECK, 'notApplicable', 'No database')
	}
	const merged = mergedFiles(root, MIGRATIONS)
	const fresh = files.filter(file => file.startsWith(`${MIGRATIONS}/`) && file.endsWith('.sql') && !merged.has(file))
	if (fresh.length === 0) {
		return skipped(CHECK, 'notApplicable', 'No new migrations')
	}
	const args = ['--reporter=gcc', '--assume-in-transaction', `--exclude=${EXCLUDED.join()}`, ...fresh]
	return runCommand(CHECK, root, 'squawk', args, {
		parse: parseSquawk,
		emptyRun: null,
		unavailable: null,
		install: 'yarn add -D squawk-cli',
		runAloneWith: 'yarn',
	})
}

function mergedFiles(root: string, migrations: string): ReadonlySet<string> {
	const base = findBase(root)
	if (base.status === 'none') {
		return new Set()
	}
	const listed = outputOf(root, 'git', ['ls-tree', '-r', '--name-only', base.commit, '--', migrations])
	return new Set(listed?.split('\n'))
}
