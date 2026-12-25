import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { z } from 'zod'

import { skipped } from '../../lib/findings.ts'
import { parseJson } from '../../lib/parseJson.ts'
import { isForTests, isGenerated, isToolSetting } from '../../lib/project.ts'
import { run } from '../../lib/run.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { browserTested } from './browserTested.ts'
import { CODE } from './catalog.ts'
import { LOADED, V8_FOLDER } from './coverageReport.ts'
import { withUnitRun } from './unitTests.ts'
import type { UnitRun } from './unitTests.ts'

const CHECK = 'coverage'
const TEST = /\.test\.tsx?$/
const SOURCE = /(?<!\.d)\.[cm]?tsx?$/

/**
 * fallow scores each function by how complex it is and how much of it the tests run (CRAP). Without a measurement fallow
 * guesses that from the imports. This check gives it what the tests check's run of the unit tests really ran, so a complex
 * function that the tests barely touch fails, and one that they test well passes. It needs no coverage package.
 */
export function coverage(project: Project): CheckResult {
	const { root, config, files } = project
	if (!CODE.includes(config.kind)) {
		return skipped(CHECK, 'notApplicable', 'Only for an app or a package')
	}
	if (!files.some(file => TEST.test(file))) {
		return skipped(CHECK, 'notApplicable', 'Nothing to check yet')
	}
	return withUnitRun(root, unit => measure(project, unit))
}

function measure(project: Project, unit: UnitRun | undefined): CheckResult {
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
	const loaded = loadedFiles(unit.coverage)
	if (loaded === null) {
		return failed([notMeasured('vitest did not say what the unit tests ran.')])
	}
	addNotLoaded(project, loaded, unit.coverage)
	return score(project, path.join(unit.coverage, V8_FOLDER))
}

/** fallow's scores, from a folder with V8's coverage. */
function score(project: Project, measured: string): CheckResult {
	const args = ['health', '--complexity', '--coverage', measured, '--format', 'json', '--quiet']
	const health = run(project.root, 'fallow', args)
	if (health.status === 'missing') {
		return skipped(CHECK, 'toolMissing', 'fallow is not installed. Run: yarn install')
	}
	const report = healthSchema.safeParse(parseJson(health.stdout))
	if (!report.success) {
		return failed([notMeasured(health.output.trim().slice(-3000))])
	}
	const { summary, findings } = report.data
	if (summary.functions_analyzed > 0 && summary.istanbul_matched === 0) {
		return failed([notMeasured('fallow found none of the functions in what the unit tests ran.')])
	}
	const elsewhere = browserTested(project)
	const over = findings
		.filter(({ exceeded, path: file }) => exceeded.includes('crap') && !elsewhere.has(file) && !isToolSetting(file))
		.map(toFinding)
	return over.length === 0 ? { status: 'passed', check: CHECK } : failed(over)
}

/** The files that the unit tests loaded, or null when the run measured nothing. */
function loadedFiles(coverageFolder: string): ReadonlySet<string> | null {
	const file = path.join(coverageFolder, LOADED)
	const loaded = z.array(z.string()).safeParse(existsSync(file) ? parseJson(readFileSync(file, 'utf8')) : null)
	// The tests load at least themselves, so without any file the measuring went wrong.
	return loaded.success && loaded.data.length > 0 ? new Set(loaded.data) : null
}

/**
 * Code that no unit test loads ran for 0%. V8 says nothing about it, and fallow would guess again: it takes a file for
 * partly tested when a test imports something that imports it, also when the test puts a fake in its place.
 */
function addNotLoaded({ root, config, files }: Project, loaded: ReadonlySet<string>, coverageFolder: string): void {
	const top = realpathSync(root)
	const result = files
		.filter(file => SOURCE.test(file) && !isForTests(file) && !isGenerated(config, file))
		.map(file => path.join(top, file))
		.filter(file => !loaded.has(file.replaceAll(path.sep, '/')) && existsSync(file))
		.map(file => {
			const endOffset = readFileSync(file, 'utf8').length
			const functions = [
				{ functionName: '', isBlockCoverage: true, ranges: [{ startOffset: 0, endOffset, count: 0 }] },
			]
			return { scriptId: '0', url: pathToFileURL(file).href, functions }
		})
	writeFileSync(path.join(coverageFolder, V8_FOLDER, 'coverage-not-loaded.json'), JSON.stringify({ result }))
}

const healthSchema = z.object({
	summary: z.object({ functions_analyzed: z.number(), istanbul_matched: z.number().default(0) }),
	findings: z.array(
		z.object({
			path: z.string(),
			line: z.number(),
			name: z.string(),
			/** The limits it is over, such as "crap" or "cyclomatic_crap". */
			exceeded: z.string(),
			crap: z.number().optional(),
			coverage_pct: z.number().optional(),
			/** "istanbul" for a measurement, also one of V8. */
			coverage_source: z.string().optional(),
		}),
	),
})
type Scored = z.infer<typeof healthSchema>['findings'][number]

function toFinding({ path: file, line, name, crap, coverage_pct: ran, coverage_source: source }: Scored): Finding {
	const how =
		source === 'istanbul' && ran !== undefined
			? `The unit tests run ${Math.round(ran)}% of it (CRAP ${crap}, measured).`
			: `What the unit tests run of it could not be measured (CRAP ${crap}, a guess from the imports).`
	return {
		rule: 'coverage/crap',
		file,
		line,
		message: `${name} is complex for how little of it the tests run. ${how}`,
		fix: 'Test the branches that no test runs yet, through the public way in, or split it into simpler functions.',
	}
}

function failed(findings: readonly Finding[]): CheckResult {
	return { status: 'failed', check: CHECK, findings }
}

function notMeasured(message: string): Finding {
	return {
		rule: 'coverage/failed',
		file: '.',
		line: 1,
		message: `Nothing was measured, so no score is given. ${message}`,
		fix: 'Run "yarn vitest --version": archkit measures with the version in its templates or newer, and sync raises it.',
	}
}
