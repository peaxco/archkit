import { parseFile } from '../../lib/ast.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import { toResult } from '../../lib/findings.ts'
import { findBase } from '../../lib/git.ts'
import type { Project } from '../../lib/project.ts'
import { isTestFile, sourceFiles } from '../../lib/project.ts'
import { outputOf, run } from '../../lib/run.ts'
import { createResolver } from '../layers/resolve.ts'
import { parseFallow } from '../tools/parsers.ts'
import { fileFacts } from './fileFacts.ts'
import { readTests } from './readTests.ts'
import { refusalFacts } from './refusalFacts.ts'

const NOT_RUN = 'tests/fallow-failed'
const TEST_RULES = new Set(['fallow/low-signal-test', 'fallow/weakened-tests', NOT_RUN])

type ListedTest = { readonly name: string; readonly line: number }
export type TestFile = {
	readonly file: string
	readonly change: 'changed' | 'unchanged'
	readonly tests: readonly ListedTest[]
}

/** Every test by name, so that nobody has to count them by hand. */
export function listTests(project: Project): TestFile[] {
	const changed = changedFiles(project.root)
	return testFiles(project)
		.map(file => parseFile(project.root, file))
		.map(parsed => ({
			file: parsed.file,
			change: changed.has(parsed.file) ? 'changed' : 'unchanged',
			tests: readTests(parsed).map(({ name, line }) => ({ name, line })),
		}))
}

/**
 * Facts for a person or an AI that reviews tests. They say where to look, not what is wrong: a fact can have a good
 * reason. That is why this isn't part of verify.
 */
export function testFacts(project: Project): CheckResult {
	const { config, root } = project
	const parsed = sourceFiles(project).map(file => parseFile(root, file))
	const tests = new Set(testFiles(project))
	const ours = parsed.filter(({ file }) => tests.has(file)).flatMap(fileFacts)
	const isKnown = ({ file, line }: Finding) => ours.some(fact => fact.file === file && fact.line === line)
	return toResult('testFacts', [
		...ours,
		...(config.kind === 'backend' ? refusalFacts(parsed, createResolver(root)) : []),
		...fallowFacts(root).filter(finding => !isKnown(finding)),
	])
}

function testFiles(project: Project): string[] {
	return sourceFiles(project).filter(file => isTestFile(file) && /\.(test|e2e)\.tsx?$/.test(file))
}

/** Changed since the branch started, with files that aren't committed yet. */
function changedFiles(root: string): ReadonlySet<string> {
	const base = findBase(root)
	if (base.status === 'none') return new Set()
	const tracked = outputOf(root, 'git', ['diff', '--relative', '--name-only', base.commit]) ?? ''
	const untracked = outputOf(root, 'git', ['ls-files', '--others', '--exclude-standard']) ?? ''
	return new Set([...tracked.split('\n'), ...untracked.split('\n')])
}

function fallowFacts(root: string): Finding[] {
	const base = findBase(root)
	const format = ['--format', 'compact', '--quiet']
	const audit = base.status === 'found' ? runFallow(root, ['audit', ...format, '--base', base.commit]) : []
	const found = [...runFallow(root, format), ...audit]
	const unique = new Map(found.map(finding => [`${finding.rule}${finding.file}${finding.line}`, finding]))
	return [...unique.values()].filter(({ rule }) => TEST_RULES.has(rule))
}

/** fallow also fails when it finds something. Failing without a finding means that it checked nothing. */
function runFallow(root: string, args: readonly string[]): Finding[] {
	const result = run(root, 'fallow', args)
	if (result.status === 'missing') return [notRun('it is not installed')]
	const found = parseFallow(result.output, root)
	return result.exitCode !== 0 && found.length === 0 ? [notRun(result.output.trim().slice(-300))] : found
}

function notRun(reason: string): Finding {
	return {
		rule: NOT_RUN,
		file: '.',
		line: 1,
		message: `fallow couldn't look for weak and weakened tests: ${reason}`,
		fix: 'Run "yarn fallow" to see the problem, or yarn install when it is missing.',
	}
}
