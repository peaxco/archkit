import { parseFile } from '../../lib/ast.ts'
import { rulePackages } from '../../lib/rulePackages.ts'
import type { ProjectKind } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'
import type { RunResult } from '../../lib/run.ts'

import { runAudit } from './audit.ts'
import { parseBiome, parseFallow, parseFallowSecurity, parseGitleaks, parseTsc } from './parsers.ts'
import { runUnitTests } from './unitTests.ts'
import type { Parser } from './parsers.ts'

export type Tool = {
	readonly check: string
	readonly stage: 'fast' | 'full'
	/** "repo" tools run once, at the top of the repository. */
	readonly scope: 'repo' | readonly ProjectKind[]
	readonly command: string
	readonly args: readonly string[]
	readonly parse: Parser | null
	/** Runs only when a matching file exists. */
	readonly needs: RegExp | null
	/**
	 * Compares with the main branch, so it needs one. "baseProject" compares with the project as it is there, so a change
	 * that starts the project is skipped: no earlier version exists, and every line of it would count as new.
	 */
	readonly compares: 'base' | 'baseProject' | 'nothing'
	/** Output of a run that passed without measuring anything. It is reported as skipped, not as passed. */
	readonly emptyRun: RegExp | null
	/** Output of a run that couldn't start because something outside the project is missing. Skipped, as a missing tool is. */
	readonly unavailable: RegExp | null
	readonly install: string
	/** What runs the command in a terminal: yarn for a package's binary, nothing for a program of its own. */
	readonly runAloneWith: 'yarn' | 'yarn exec' | null
	/** Runs the command its own way, in place of a plain run. */
	readonly runWith: ((root: string, args: readonly string[], timeoutMs: number) => RunResult) | null
	/** How long it may take before it is stopped and reported as timed out. */
	readonly timeoutMinutes: number
	/** Findings that another check already decides. They don't fail this one, and a run with only those passes. */
	readonly guardedElsewhere: ((finding: Finding) => boolean) | null
	/** Findings that ask for nothing in this project. They don't fail the check either. */
	readonly excused: ((finding: Finding, project: Project) => boolean) | null
}

export const CODE: readonly ProjectKind[] = ['backend', 'frontend', 'waku', 'contracts', 'library']
/** A live test is left out of the run, and a run that finds no test fails. */
export const UNIT_TEST = /(?<!\.live)\.test\.tsx?$/
const DEFAULTS = {
	stage: 'full',
	parse: null,
	needs: null,
	compares: 'nothing',
	emptyRun: null,
	unavailable: null,
	install: 'yarn install',
	runAloneWith: 'yarn',
	runWith: null,
	guardedElsewhere: null,
	excused: null,
	timeoutMinutes: 15,
} as const

/**
 * waku build takes a WAKU_PUBLIC_ variable only from its process, .env or .env.local, and CI has neither file. Node reads
 * .env.test into the process, and for that it needs the file behind the command.
 */
const WAKU_TEST_BUILD = `node --env-file-if-exists=.env.test "$(node -p "require.resolve('waku/package.json')")/../cli.js" build`

/** The checks a commit waits for. */
const FAST_TIMEOUT = 5

/**
 * init gives a backend validate() and defineErrors(), and a frontend request(), which only a domain can use. Until the
 * first one is there, they wait for it. After that, what no domain uses is dead code like any other.
 */
const UNUSED = new Set(['fallow/unused-export', 'fallow/unused-re-export', 'fallow/test-only-export'])
const STARTS_WITH_CODE: readonly ProjectKind[] = ['backend', 'frontend', 'waku']
const waitsForDomain = ({ rule, file }: Finding, { config, files }: Project) =>
	STARTS_WITH_CODE.includes(config.kind) &&
	UNUSED.has(rule) &&
	file.startsWith('src/lib/') &&
	!files.some(one => /^src\/domains\/.+\.tsx?$/.test(one))

/** Not every Waku app has each of these folders, so what is there for one waits for the first domain that has it. */
const USED_FROM: Readonly<Record<string, string>> = {
	answer: 'serverFunctions',
	upstream: 'upstream',
	validation: 'routes',
}
const UNUSED_FILE = new Set([...UNUSED, 'fallow/unused-file', 'fallow/unused-type'])
const waitsForItsUser = ({ rule, file }: Finding, { config, files }: Project) => {
	const user = file.startsWith('src/lib/') ? USED_FROM[file.split('/')[2] ?? ''] : undefined
	return (
		config.kind === 'waku' &&
		user !== undefined &&
		UNUSED_FILE.has(rule) &&
		!files.some(one => one.startsWith('src/domains/') && one.split('/')[3] === user)
	)
}

/** An index.ts that only passes names on has nothing to test. What it names is reported by itself. */
const UNTESTED_CODE = new Set(['fallow/untested-file', 'fallow/untested-export'])
const isOnlyList = ({ rule, file }: Finding, { root }: Project) =>
	UNTESTED_CODE.has(rule) &&
	/\/index\.tsx?$/.test(file) &&
	parseFile(root, file).program.body.every(
		statement => statement.type === 'ExportNamedDeclaration' && statement.source !== null,
	)

/**
 * fallow's score of complexity and untested code together (CRAP). Here fallow guesses what the tests run, so it would fail a
 * function that they test well. The coverage check measures it. The limits on complexity itself stay with fallow.
 */
const isGuessedCrap = ({ rule, message }: Finding) =>
	rule === 'fallow/high-complexity' && /\bexceeded=crap(?:,|$)/.test(message)

/**
 * For fallow, a file that a story imports belongs to the app, and an export of it that only tests and stories use to nobody.
 * In src/testing that is what the export is for. An export that nothing uses is still reported.
 */
const helpsStories = ({ rule, file }: Finding, { config }: Project) =>
	config.kind === 'library' && rule === 'fallow/test-only-export' && file.startsWith('src/testing/')

/** A package may be there only for the rules it brings, before the first import from it. packageRules asks for it. */
const UNUSED_PACKAGE = new Set(['fallow/unused-dep', 'fallow/unused-devdep', 'fallow/unused-optionaldep'])
const bringsRules = ({ rule, file, message }: Finding, { config }: Project) =>
	UNUSED_PACKAGE.has(rule) && file === 'package.json' && rulePackages(config).includes(message)

const isExcused = (finding: Finding, project: Project) =>
	waitsForDomain(finding, project) ||
	waitsForItsUser(finding, project) ||
	isOnlyList(finding, project) ||
	helpsStories(finding, project) ||
	bringsRules(finding, project)

/**
 * On the command line, so a project can't turn them down in its own config. A change fails that removes, skips or empties a
 * test, and so does one that makes code over a complexity limit more complex still. Not a lowered rule or threshold: the
 * setup check refuses any that differs from archkit's, and archkit's own upgrades lower some. Not a suppression: one with a
 * reason is allowed. Not a moved security sink: moving code would fail, and the security check covers new ones.
 */
const AUDIT_GATES = ['--fail-on-weakening=test-weakened', '--worsened', 'error', '--fail-on-parse-error'] as const

const GITLEAKS = {
	scope: 'repo',
	command: 'gitleaks',
	parse: parseGitleaks,
	install: 'brew install gitleaks',
	runAloneWith: null,
} as const

export const TOOLS: readonly Tool[] = [
	{
		...DEFAULTS,
		check: 'types',
		stage: 'fast',
		timeoutMinutes: FAST_TIMEOUT,
		scope: CODE,
		command: 'tsc',
		args: ['-p', '.', '--pretty', 'false'],
		parse: parseTsc,
	},
	{
		...DEFAULTS,
		check: 'biome',
		stage: 'fast',
		timeoutMinutes: FAST_TIMEOUT,
		scope: 'repo',
		command: 'biome',
		args: ['check', '--error-on-warnings', '--reporter=github', '--max-diagnostics=200', '.'],
		parse: parseBiome,
	},
	{
		...DEFAULTS,
		check: 'prettier',
		stage: 'fast',
		timeoutMinutes: FAST_TIMEOUT,
		scope: 'repo',
		command: 'prettier',
		args: ['--check', '**/*.{md,yml,yaml}', '--no-error-on-unmatched-pattern'],
	},
	{
		...DEFAULTS,
		check: 'fallow',
		stage: 'fast',
		timeoutMinutes: FAST_TIMEOUT,
		scope: CODE,
		command: 'fallow',
		// Without --fail-on-issues, duplicated code is reported but passes. A file fallow can't parse is checked by nothing.
		args: ['--format', 'compact', '--quiet', '--fail-on-issues', '--fail-on-parse-error'],
		parse: parseFallow,
		guardedElsewhere: isGuessedCrap,
		excused: isExcused,
	},
	{
		...DEFAULTS,
		check: 'monorepo',
		stage: 'fast',
		timeoutMinutes: FAST_TIMEOUT,
		scope: ['monorepo'],
		command: 'sherif',
		args: ['--fail-on-warnings'],
	},
	{
		...DEFAULTS,
		check: 'changes',
		scope: CODE,
		command: 'fallow',
		args: ['audit', '--format', 'compact', '--quiet', ...AUDIT_GATES],
		parse: parseFallow,
		excused: isExcused,
		runWith: runAudit,
		compares: 'baseProject',
		// fallow counts a lowered rule, a new override or entry in its config as weakened tests. The setup check already
		// refuses a config that differs from archkit's, and an archkit upgrade that lowers a rule must pass.
		guardedElsewhere: finding =>
			isGuessedCrap(finding) || (finding.rule === 'fallow/weakened-tests' && finding.file === '.fallowrc.json'),
	},
	{
		...DEFAULTS,
		check: 'security',
		scope: CODE,
		command: 'fallow',
		// Fails when the change adds a place where outside data may reach SQL, HTML, a shell, a URL or a file path.
		args: ['security', '--gate', 'new', '--format', 'json', '--quiet'],
		parse: parseFallowSecurity,
		compares: 'base',
	},
	{
		...DEFAULTS,
		check: 'tests',
		scope: CODE,
		command: 'vitest',
		args: ['run', '--project', 'unit'],
		needs: UNIT_TEST,
		// With Node's coverage on, so that the coverage check needn't run them again.
		runWith: runUnitTests,
	},
	{
		...DEFAULTS,
		check: 'migrations',
		scope: ['backend', 'waku'],
		command: 'drizzle-kit',
		args: ['check'],
		needs: /(^|\/)_journal\.json$/,
	},
	{
		...DEFAULTS,
		check: 'e2e',
		// A library may try its code in a real browser too.
		scope: ['frontend', 'waku', 'library'],
		command: 'playwright',
		args: ['test'],
		needs: /\.e2e\.ts$/,
		install: 'yarn playwright install chromium',
	},
	{
		...DEFAULTS,
		// The app's own script compares the screenshots, with Chrome in Docker.
		check: 'visual',
		scope: ['frontend'],
		command: 'yarn',
		args: ['run', 'test:visual'],
		needs: /\.visual\.test\.tsx$/,
		unavailable: /^(?:Docker is not running|Playwright is not installed)\b.*$/m,
		runAloneWith: null,
	},
	{
		...DEFAULTS,
		check: 'bundleSize',
		timeoutMinutes: 10,
		scope: ['frontend'],
		command: 'sh',
		args: ['-c', 'vite build --mode test --logLevel error && size-limit'],
		runAloneWith: 'yarn exec',
	},
	{
		...DEFAULTS,
		// The build also makes the static pages, and fails when one of them needs a request.
		check: 'bundleSize',
		timeoutMinutes: 10,
		scope: ['waku'],
		command: 'sh',
		args: ['-c', `${WAKU_TEST_BUILD} && size-limit`],
		runAloneWith: 'yarn exec',
	},
	{
		...DEFAULTS,
		// The commit hook runs this one, so a secret is stopped before it gets into a commit.
		check: 'stagedSecrets',
		stage: 'fast',
		timeoutMinutes: FAST_TIMEOUT,
		...GITLEAKS,
		args: ['git', '--pre-commit', '--staged', '--no-banner', '--redact', '--verbose', '.'],
	},
	{
		...DEFAULTS,
		// Every commit, because a secret that was deleted again is still in the history. Scanning the folder instead
		// would also read ignored files, such as a real .env. Only what can be pushed: branches, tags and remote branches.
		// gitleaks' own default is every ref, which takes in refs tools keep for themselves and never push, such as
		// an orchestrator's checkpoints of a worktree, and fails on a secret that already left every branch.
		check: 'secrets',
		...GITLEAKS,
		args: [
			'git',
			'--log-opts=--full-history --branches --tags --remotes',
			'--no-banner',
			'--redact',
			'--verbose',
			'.',
		],
	},
]
