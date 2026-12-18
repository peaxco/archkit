import { skipped, toResult } from '../../lib/findings.ts'
import { findBase } from '../../lib/git.ts'
import { describeMutant, runMutation, survivors } from '../tools/mutationReport.ts'
import type { CheckResult } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

const CHECK = 'survivors'

/** Small changes to the code that no test noticed. */
export function survivorFacts(project: Project): CheckResult {
	const { root } = project
	const base = findBase(root)
	if (base.status === 'none') {
		return notMeasured(base.reason)
	}
	const { result, report } = runMutation(project, base.commit)
	if (result.status === 'missing') {
		return notMeasured('fallow is not installed')
	}
	if (report === null) {
		return notMeasured(`fallow gave no report: ${result.output.slice(-300)}`)
	}
	const findings = survivors(root, report).map(mutant => ({
		rule: mutant.status === 'survived' ? 'tests/unnoticed-change' : 'tests/never-run',
		file: mutant.file,
		line: mutant.line,
		message: describeMutant(root, mutant),
		fix: 'If this decision matters, add a check that depends on it.',
	}))
	return toResult(CHECK, findings)
}

function notMeasured(reason: string): CheckResult {
	return skipped(CHECK, 'toolMissing', reason)
}
