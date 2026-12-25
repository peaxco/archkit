import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import { skipped, toResult } from '../../lib/findings.ts'
import { hasServer, MIGRATIONS } from '../../lib/config.ts'
import { findBase } from '../../lib/git.ts'
import type { Project } from '../../lib/project.ts'
import { listFiles } from '../../lib/project.ts'
import { outputOf } from '../../lib/run.ts'
import { runGenerator } from '../../lib/runGenerator.ts'

const CHECK = 'generated'

export function generated(project: Project): CheckResult {
	const { root, config } = project
	if (config.generators.length === 0 && !hasServer(config.kind)) {
		return skipped(CHECK, 'notApplicable', 'No generators in archkit.json')
	}
	const migrations = hasServer(config.kind) ? checkMigrations(root, MIGRATIONS) : toResult(CHECK, [])
	const findings = [...(migrations.status === 'failed' ? migrations.findings : []), ...checkGenerators(project)]
	return findings.length === 0 ? migrations : toResult(CHECK, findings)
}

/** A migration that reached the main branch has run somewhere, so it can't change any more. */
function checkMigrations(root: string, migrations: string): CheckResult {
	const base = findBase(root)
	// On the first commit, no migration has been merged yet.
	if (base.status === 'none') {
		const { cause, reason } = base
		return cause === 'notApplicable' ? toResult(CHECK, []) : skipped(CHECK, cause, reason)
	}
	const options = ['--relative', '--name-only', '--no-renames', '--diff-filter=MD']
	const changed = outputOf(root, 'git', ['diff', ...options, base.commit, '--', migrations])
	if (changed === null) {
		const reason = `git can't compare the migrations with ${base.commit}`
		return skipped(CHECK, 'nothingToCompareWith', reason)
	}
	return toResult(
		CHECK,
		changed
			.split('\n')
			.filter(file => file !== '' && !file.endsWith('_journal.json'))
			.map(file =>
				finding(
					file,
					'generated/migration-changed',
					'This migration is already on the main branch, so it may have run in production.',
					'Restore it, change the Drizzle schema and generate a new migration.',
				),
			),
	)
}

/** Runs each generator and compares. New output stays in place, ready to commit. */
function checkGenerators({ root, config }: Project): Finding[] {
	return config.generators.flatMap(({ command, paths }) => {
		const before = hashes(root, paths)
		const result = runGenerator(root, command)
		if (result.status === 'failed') {
			const { reason, fix } = result
			return [finding('archkit.json', 'generated/generator-failed', `"${command}" failed: ${reason}`, fix)]
		}
		const after = hashes(root, paths)
		const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
			file => before.get(file) !== after.get(file),
		)
		return changed.map(file =>
			finding(
				file,
				'generated/out-of-date',
				`"${command}" produces something else.`,
				'Commit the regenerated file. Never edit it by hand.',
			),
		)
	})
}

function hashes(root: string, paths: readonly string[]): Map<string, string> {
	const files = listFiles(root).filter(file => paths.some(start => file === start || file.startsWith(`${start}/`)))
	return new Map(
		files.map(file => [
			file,
			createHash('sha256')
				.update(readFileSync(path.join(root, file)))
				.digest('hex'),
		]),
	)
}

function finding(file: string, rule: string, message: string, fix: string): Finding {
	return { rule, file, line: 1, message, fix }
}
