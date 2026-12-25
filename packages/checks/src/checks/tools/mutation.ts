import { skipped, toResult } from '../../lib/findings.ts'
import { findBase } from '../../lib/git.ts'
import { DEFAULT_TIMEOUT_MS } from '../../lib/run.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { browserTested } from './browserTested.ts'
import { CODE, UNIT_TEST } from './catalog.ts'
import { listMutants, runMutation, survivors } from './mutationReport.ts'
import { describeNeverRun, neverRun, withoutUntestable } from './neverRun.ts'
import { untestedRefusals } from './refusals.ts'
import { timedOut, unparsed } from './runTool.ts'
import type { Mutant, MutationReport } from './mutationReport.ts'

const CHECK = 'mutation'
/** Not fallow's own command: that one would take permission checks out with the network within reach. */
const ALONE = 'yarn archkit verify --only mutation'

/** Coverage says what the tests run. This says what they notice: the changed code is broken in small ways. */
export function mutation(project: Project): CheckResult {
	if (!CODE.includes(project.config.kind)) {
		return skipped(CHECK, 'notApplicable', 'Only for an app or a package')
	}
	if (!project.files.some(file => UNIT_TEST.test(file))) {
		return skipped(CHECK, 'notApplicable', 'Nothing to check yet')
	}
	const base = findBase(project.root)
	if (base.status === 'none') {
		return skipped(CHECK, base.cause, base.reason)
	}
	const { result, report } = runMutation(project, base.commit)
	if (result.status === 'missing') {
		return skipped(CHECK, 'toolMissing', 'fallow is not installed. Run: yarn install')
	}
	if (result.timedOut) {
		return toResult(CHECK, [timedOut(CHECK, ALONE, result.output, DEFAULT_TIMEOUT_MS)])
	}
	if (report === null) {
		return toResult(CHECK, [unparsed(CHECK, ALONE, result.output)])
	}
	return judge(project, report, result.exitCode)
}

function judge(project: Project, report: MutationReport, exitCode: number): CheckResult {
	const { status } = report.gate_outcomes['mutation-min-score']
	const unnoticed = survivors(project.root, report)
	const elsewhere = browserTested(project)
	const measured = withoutUntestable(
		project.root,
		unnoticed.filter(({ file }) => !elsewhere.has(file)),
	)
	const missed = neverRun(project.root, report, measured)
	const others = measured.filter(mutant => !missed.includes(mutant))
	const findings = [
		...untestedRefusals(project, unnoticed),
		...(status === 'fail' ? [lowScore(project.root, report, others)] : []),
		...(missed.length > 0 ? [describeNeverRun(project.root, missed)] : []),
	]
	if (findings.length === 0 && exitCode !== 0) {
		return toResult(CHECK, [unparsed(CHECK, ALONE, report.errors.map(({ message }) => message).join('\n'))])
	}
	if (findings.length === 0 && status === 'skipped') {
		return skipped(CHECK, 'notApplicable', 'Nothing in this change can be measured')
	}
	return toResult(CHECK, findings.length === 0 ? [] : [...findings, ...leftOut(report)])
}

/** They may be the very tests that would have noticed, so they belong next to what went unnoticed. */
function leftOut({ baseline_failures: failures }: MutationReport): Finding[] {
	return failures.map(({ file, test_id: test, message }) => ({
		rule: 'mutation/test-left-out',
		file,
		line: 1,
		message: `"${test.split('::').at(-1)}" failed before archkit broke anything, so it didn't count: ${message.split('\n')[0]}`,
		fix: 'Make it pass without the network: while archkit breaks code, tests only reach this machine.',
	}))
}

function lowScore(root: string, report: MutationReport, unnoticed: readonly Mutant[]): Finding {
	const { observed, threshold } = report.gate_outcomes['mutation-min-score']
	return {
		rule: 'mutation/low-score',
		file: '.',
		line: 1,
		message: [
			`The tests noticed ${Math.floor(observed ?? 0)}% of the ways archkit broke the changed code, and ${threshold}% is the least. Not noticed:`,
			...listMutants(root, unnoticed),
		].join('\n'),
		fix: 'Add checks for the decisions among them. yarn archkit test-facts lists them all.',
	}
}
