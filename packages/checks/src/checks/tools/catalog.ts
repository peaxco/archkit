import type { ProjectKind } from '../../lib/config.ts'
import type { Parser } from './parsers.ts'
import { parseBiome, parseFallow, parseGitleaks, parseTsc } from './parsers.ts'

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
	/** Compares with the main branch, so it needs one. */
	readonly compares: 'base' | 'nothing'
	/** Output of a run that passed without measuring anything. It is reported as skipped, not as passed. */
	readonly emptyRun: RegExp | null
	readonly install: string
}

const CODE: readonly ProjectKind[] = ['backend', 'frontend', 'contracts']
const DEFAULTS = {
	stage: 'full',
	parse: null,
	needs: null,
	compares: 'nothing',
	emptyRun: null,
	install: 'yarn install',
} as const

/** fallow 3.57 can't read back its own mutation cache: every second run would fail. */
export const MUTATION = ['mutation', '--allow-dirty', '--no-cache', '--time-budget', '10m', '--quiet'] as const

const GITLEAKS = { scope: 'repo', command: 'gitleaks', parse: parseGitleaks, install: 'brew install gitleaks' } as const

export const TOOLS: readonly Tool[] = [
	{
		...DEFAULTS,
		check: 'types',
		stage: 'fast',
		scope: CODE,
		command: 'tsc',
		args: ['-p', '.', '--pretty', 'false'],
		parse: parseTsc,
	},
	{
		...DEFAULTS,
		check: 'biome',
		stage: 'fast',
		scope: 'repo',
		command: 'biome',
		args: ['check', '--error-on-warnings', '--reporter=github', '--max-diagnostics=200', '.'],
		parse: parseBiome,
	},
	{
		...DEFAULTS,
		check: 'prettier',
		stage: 'fast',
		scope: 'repo',
		command: 'prettier',
		args: ['--check', '**/*.{md,yml,yaml}', '--no-error-on-unmatched-pattern'],
	},
	{
		...DEFAULTS,
		check: 'fallow',
		stage: 'fast',
		scope: CODE,
		command: 'fallow',
		// Without --fail-on-issues, duplicated code is reported but passes.
		args: ['--format', 'compact', '--quiet', '--fail-on-issues'],
		parse: parseFallow,
	},
	{
		...DEFAULTS,
		check: 'monorepo',
		stage: 'fast',
		scope: ['monorepo'],
		command: 'sherif',
		args: ['--fail-on-warnings'],
	},
	{
		...DEFAULTS,
		check: 'changes',
		scope: CODE,
		command: 'fallow',
		args: ['audit', '--format', 'compact', '--quiet'],
		parse: parseFallow,
		compares: 'base',
	},
	{
		...DEFAULTS,
		check: 'tests',
		scope: CODE,
		command: 'vitest',
		args: ['run', '--project', 'unit'],
		needs: /\.test\.tsx?$/,
	},
	{
		...DEFAULTS,
		check: 'mutation',
		scope: CODE,
		command: 'fallow',
		args: MUTATION,
		emptyRun: /Minimum score \d+%: not measured/,
		needs: /\.test\.tsx?$/,
		compares: 'base',
	},
	{
		...DEFAULTS,
		check: 'migrations',
		scope: ['backend'],
		command: 'drizzle-kit',
		args: ['check'],
		needs: /(^|\/)_journal\.json$/,
	},
	{
		...DEFAULTS,
		check: 'e2e',
		scope: ['frontend'],
		command: 'playwright',
		args: ['test'],
		needs: /\.e2e\.ts$/,
		install: 'yarn playwright install chromium',
	},
	{
		...DEFAULTS,
		check: 'bundleSize',
		scope: ['frontend'],
		command: 'sh',
		args: ['-c', 'vite build --mode test --logLevel error && size-limit'],
	},
	{
		...DEFAULTS,
		// The commit hook runs this one, so a secret is stopped before it gets into a commit.
		check: 'stagedSecrets',
		stage: 'fast',
		...GITLEAKS,
		args: ['git', '--pre-commit', '--staged', '--no-banner', '--redact', '--verbose', '.'],
	},
	{
		...DEFAULTS,
		// Every commit, because a secret that was deleted again is still in the history. Scanning the folder instead
		// would also read ignored files, such as a real .env.
		check: 'secrets',
		...GITLEAKS,
		args: ['git', '--no-banner', '--redact', '--verbose', '.'],
	},
]
