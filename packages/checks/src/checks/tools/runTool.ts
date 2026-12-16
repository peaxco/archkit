import { CONFIG_FILE } from '../../lib/config.ts'
import { skipped } from '../../lib/findings.ts'
import { findBase, hasFileAt } from '../../lib/git.ts'
import { run } from '../../lib/run.ts'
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
	return runCommand(check, project.root, tool.command, args, tool)
}

type Reading = Pick<Tool, 'parse' | 'install' | 'emptyRun' | 'unavailable' | 'runAloneWith'> &
	Partial<Pick<Tool, 'runWith' | 'guardedElsewhere'>>

export function runCommand(
	check: string,
	root: string,
	command: string,
	args: readonly string[],
	reading: Reading,
): CheckResult {
	const result = reading.runWith?.(root, args) ?? run(root, command, args)
	if (result.status === 'missing') {
		return skipped(check, 'toolMissing', `${command} is not installed. Run: ${reading.install}`)
	}
	if (result.exitCode === 0) {
		const isEmpty = reading.emptyRun?.test(result.output) ?? false
		return isEmpty
			? skipped(check, 'notApplicable', 'Nothing in this change can be measured')
			: { status: 'passed', check }
	}
	const missing = reading.unavailable?.exec(result.output)?.[0]
	if (missing !== undefined) {
		return skipped(check, 'toolMissing', missing)
	}
	const parsed = reading.parse?.(result.output, root) ?? []
	const findings = parsed.filter(finding => !(reading.guardedElsewhere?.(finding) ?? false))
	if (parsed.length > 0 && findings.length === 0) {
		return { status: 'passed', check }
	}
	const alone = [reading.runAloneWith, command, ...args.map(quoted)].filter(part => part !== null).join(' ')
	return {
		status: 'failed',
		check,
		findings: findings.length > 0 ? findings : [unparsed(check, alone, result.output)],
	}
}

/** Shells read *, {, & and spaces themselves, so such an argument is quoted. */
function quoted(arg: string): string {
	return /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", `'\\''`)}'`
}

/** A tool can fail without a line we recognise, such as a crash. The failure must still show. */
function unparsed(check: string, alone: string, output: string): Finding {
	return {
		rule: `${check}/failed`,
		file: '.',
		line: 1,
		message: output.trim().slice(-3000),
		fix: `Run it alone: ${alone}`,
	}
}
