import type { CheckResult, Finding } from '../../lib/findings.ts'
import { skipped } from '../../lib/findings.ts'
import { findBase } from '../../lib/git.ts'
import type { Project } from '../../lib/project.ts'
import { run } from '../../lib/run.ts'
import { isRepoRoot } from '../../lib/workspace.ts'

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
	if (tool.compares === 'base') {
		const base = findBase(project.root)
		if (base.status === 'none') return skipped(check, base.cause, base.reason)
		args.push('--base', base.commit)
	}
	return runCommand(check, project.root, tool.command, args, tool)
}

type Reading = Pick<Tool, 'parse' | 'install' | 'emptyRun'>

export function runCommand(
	check: string,
	root: string,
	command: string,
	args: readonly string[],
	reading: Reading,
): CheckResult {
	const result = run(root, command, args)
	if (result.status === 'missing') {
		return skipped(check, 'toolMissing', `${command} is not installed. Run: ${reading.install}`)
	}
	if (result.exitCode === 0) {
		const isEmpty = reading.emptyRun?.test(result.output) ?? false
		return isEmpty
			? skipped(check, 'notApplicable', 'Nothing in this change can be measured')
			: { status: 'passed', check }
	}
	const parsed = reading.parse?.(result.output, root) ?? []
	return {
		status: 'failed',
		check,
		findings: parsed.length > 0 ? parsed : [unparsed(check, command, args, result.output)],
	}
}

/** A tool can fail without a line we recognise, such as a crash. The failure must still show. */
function unparsed(check: string, command: string, args: readonly string[], output: string): Finding {
	return {
		rule: `${check}/failed`,
		file: '.',
		line: 1,
		message: output.trim().slice(-3000),
		fix: `Run it alone: yarn ${command} ${args.join(' ')}`,
	}
}
