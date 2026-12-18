import { CONFIG_FILE } from '../../lib/config.ts'
import { skipped } from '../../lib/findings.ts'
import { findBase, hasFileAt } from '../../lib/git.ts'
import { DEFAULT_TIMEOUT_MS, run } from '../../lib/run.ts'
import { isRepoRoot } from '../../lib/workspace.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import type { Tool } from './catalog.ts'

export function appliesTo(tool: Tool, project: Project): boolean {
	return tool.scope === 'repo' ? isRepoRoot(project.root) : tool.scope.includes(project.config.kind)
}

export function runTool(tool: Tool, project: Project): CheckResult {
	const { check, needs } = tool
	if (needs !== null && !project.files.some(file => needs.test(file))) {
		return skipped(check, 'notApplicable', 'Nothing to check yet')
	}
	const args = [...tool.args]
	if (tool.compares !== 'nothing') {
		const base = findBase(project.root)
		if (base.status === 'none') {
			return skipped(check, base.cause, base.reason)
		}
		if (tool.compares === 'baseProject' && !hasFileAt(project.root, base.commit, CONFIG_FILE)) {
			return skipped(
				check,
				'notApplicable',
				'This change starts the project, so there is no earlier version of it',
			)
		}
		args.push('--base', base.commit)
	}
	const isGuarded = (finding: Finding) =>
		(tool.guardedElsewhere?.(finding) ?? false) || (tool.excused?.(finding, project) ?? false)
	return runCommand(check, project.root, tool.command, args, { ...tool, guardedElsewhere: isGuarded })
}

type Reading = Pick<Tool, 'parse' | 'install' | 'emptyRun' | 'unavailable' | 'runAloneWith'> &
	Partial<Pick<Tool, 'runWith' | 'guardedElsewhere' | 'timeoutMinutes'>>

export function runCommand(
	check: string,
	root: string,
	command: string,
	args: readonly string[],
	reading: Reading,
): CheckResult {
	const timeoutMs = (reading.timeoutMinutes ?? DEFAULT_TIMEOUT_MS / 60_000) * 60_000
	const result = reading.runWith?.(root, args, timeoutMs) ?? run(root, command, args, {}, timeoutMs)
	if (result.status === 'missing') {
		return skipped(check, 'toolMissing', `${command} is not installed. Run: ${reading.install}`)
	}
	const alone = [reading.runAloneWith, command, ...args.map(quoted)].filter(part => part !== null).join(' ')
	if (result.timedOut) {
		return { status: 'failed', check, findings: [timedOut(check, alone, result.output, timeoutMs)] }
	}
	if (result.exitCode === 0) {
		const isEmpty = reading.emptyRun?.test(result.output) ?? false
		return isEmpty
			? skipped(check, 'notApplicable', 'Nothing in this change can be measured')
			: { status: 'passed', check }
	}
	return readFailure(check, root, alone, result.output, reading)
}

/** A run that ended with an error: something outside the project missing, findings, or output nobody could read. */
function readFailure(check: string, root: string, alone: string, output: string, reading: Reading): CheckResult {
	const missing = reading.unavailable?.exec(output)?.[0]
	if (missing !== undefined) {
		return skipped(check, 'toolMissing', missing)
	}
	const parsed = reading.parse?.(output, root) ?? []
	const findings = parsed.filter(finding => !(reading.guardedElsewhere?.(finding) ?? false))
	if (parsed.length > 0 && findings.length === 0) {
		return { status: 'passed', check }
	}
	return { status: 'failed', check, findings: findings.length > 0 ? findings : [unparsed(check, alone, output)] }
}

/** Shells read *, {, & and spaces themselves, so such an argument is quoted. */
function quoted(arg: string): string {
	return /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", `'\\''`)}'`
}

/** A tool can fail without a line we recognise, such as a crash. The failure must still show. */
export function unparsed(check: string, alone: string, output: string): Finding {
	return {
		rule: `${check}/failed`,
		file: '.',
		line: 1,
		message: output.trim().slice(-3000),
		fix: `Run it alone: ${alone}`,
	}
}

/** A run that hangs, such as a test that waits for something that never comes. What it printed shows where. */
export function timedOut(check: string, alone: string, output: string, timeoutMs: number): Finding {
	return {
		rule: `${check}/timed-out`,
		file: '.',
		line: 1,
		message: `It was stopped after ${timeoutMs / 60_000} minutes. The end of what it printed:\n${output.trim().slice(-1500)}`,
		fix: `Run it alone and see where it waits: ${alone}`,
	}
}
