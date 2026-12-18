import { skipped } from '../../lib/findings.ts'
import { run } from '../../lib/run.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { parseCrap } from './parsers.ts'
import { withUnitRun } from './unitTests.ts'
import type { UnitRun } from './unitTests.ts'

const CHECK = 'coverage'
const CODE = new Set(['backend', 'frontend', 'contracts'])
const TEST = /\.test\.tsx?$/
/**
 * fallow scores each function by how complex it is and how much of it the tests run (CRAP). The fallow check can only
 * guess what the tests run. This one gives fallow what the tests check's run of the unit tests really ran, measured by
 * Node itself, so a complex function that the tests barely touch fails. It needs no coverage package.
 */
export function coverage(project: Project): CheckResult {
	const { root, config, files } = project
	if (!CODE.has(config.kind)) {
		return skipped(CHECK, 'notApplicable', 'Only for an app or a package')
	}
	if (!files.some(file => TEST.test(file))) {
		return skipped(CHECK, 'notApplicable', 'Nothing to check yet')
	}
	return withUnitRun(root, unit => measure(root, unit))
}

function measure(root: string, unit: UnitRun | undefined): CheckResult {
	if (unit === undefined) {
		return skipped(CHECK, 'notApplicable', 'The tests check did not run, so nothing was measured')
	}
	const tests = unit.result
	if (tests.status === 'missing') {
		return skipped(CHECK, 'toolMissing', 'vitest is not installed. Run: yarn install')
	}
	if (tests.exitCode !== 0) {
		return skipped(
			CHECK,
			'notApplicable',
			'The unit tests fail, so what they ran means nothing yet: see the tests check',
		)
	}
	const health = run(root, 'fallow', ['health', '--coverage', unit.coverage, '--format', 'compact', '--quiet'])
	if (health.status === 'missing') {
		return skipped(CHECK, 'toolMissing', 'fallow is not installed. Run: yarn install')
	}
	if (health.exitCode !== 0 && health.exitCode !== 1) {
		return failed([couldNotMeasure(health.output)])
	}
	const findings = parseCrap(health.output, root)
	return findings.length === 0 ? { status: 'passed', check: CHECK } : failed(findings)
}

function failed(findings: readonly Finding[]): CheckResult {
	return { status: 'failed', check: CHECK, findings }
}

function couldNotMeasure(output: string): Finding {
	return {
		rule: 'coverage/failed',
		file: '.',
		line: 1,
		message: output.trim().slice(-3000),
		fix: 'Run "NODE_V8_COVERAGE=.coverage yarn vitest run --project unit", then "yarn fallow health --coverage .coverage".',
	}
}
