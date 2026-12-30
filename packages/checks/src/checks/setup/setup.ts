import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { copiedSkillsVersion, SKILLS_VERSION_FILE } from '../../commands/skills.ts'
import { hasServer } from '../../lib/config.ts'
import { toResult } from '../../lib/findings.ts'
import { isSameText } from '../../lib/lines.ts'
import { ownVersionNumber, PACKAGE_ROOT } from '../../lib/ownFiles.ts'
import { parseJson } from '../../lib/parseJson.ts'
import { filesOfGit } from '../../lib/project.ts'
import { run } from '../../lib/run.ts'
import { orSync, partsOf } from '../../lib/sharedConfigs.ts'
import { exemptPaths, isRepoRoot, repoParts, uncheckedWorkspaces } from '../../lib/workspace.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { checkBiomeConfig, checkSingleBiomeConfig } from './biomeConfig.ts'
import { CODE_OWNERS, checkCodeOwners } from './codeOwners.ts'
import { checkEnvironmentExample } from './environment.ts'
import { checkFallowConfig, checkLibraryDomains } from './fallowConfig.ts'
import { checkLiveTests } from './liveTests.ts'
import { checkPackageExports } from './packageExports.ts'
import { checkQueues } from './queues.ts'
import { checkTypescript } from './typescript.ts'

const MINIMUM_NODE = 24

const WORKFLOW = '.github/workflows/verify.yml'

/** Files that init copies from archkit as they are. */
const COPIES = [
	['commitlint.config.mjs', 'configs/commitlint.mjs'],
	['.prettierrc.json', 'configs/prettier.json'],
] as const

const packageSchema = z.looseObject({ packageManager: z.string().optional() })

export function setup(project: Project): CheckResult {
	const { root, config } = project
	const findings = checkManifest(root)
	if (isRepoRoot(root)) {
		findings.push(...checkRepo(project))
	}
	if (config.kind !== 'monorepo') {
		findings.push(...checkTypescript(project), ...checkFallow(project), ...checkLiveTests(project))
	}
	if (hasServer(config.kind) || config.kind === 'frontend') {
		findings.push(...checkEnvironmentExample(root, config.kind), ...checkQueues(project))
	}
	if (config.kind === 'frontend' || config.kind === 'waku' || config.kind === 'library') {
		findings.push(...checkPlaywright(root))
	}
	if (config.kind === 'library') {
		findings.push(...checkPackageExports(project, readJson(root, 'package.json')))
	}
	return toResult('setup', findings)
}

/** With testDir: 'src', fallow takes all of src for test files and quietly stops checking it. */
function checkPlaywright(root: string): Finding[] {
	if (!/\btestDir\b/.test(read(root, 'playwright.config.ts'))) {
		return []
	}
	return [
		finding(
			'playwright-testdir',
			'playwright.config.ts',
			'testDir makes fallow treat that whole folder as tests and stop checking it.',
			"Remove it and use testMatch: 'src/**/__tests__/*.e2e.ts'.",
		),
	]
}

function checkManifest(root: string): Finding[] {
	return packageSchema.safeParse(readJson(root, 'package.json')).success
		? []
		: [finding('manifest', 'package.json', "It can't be read.", 'Add a valid package.json.')]
}

function checkRepo(project: Project): Finding[] {
	const { root } = project
	const findings: Finding[] = []
	const node = Number.parseInt(read(root, '.nvmrc').replace(/^v/, ''), 10)
	if (!(node >= MINIMUM_NODE)) {
		findings.push(
			finding(
				'node-version',
				'.nvmrc',
				`It must ask for Node ${MINIMUM_NODE} or newer.`,
				`Write ${MINIMUM_NODE} in it.`,
			),
		)
	}
	if (!/^nodeLinker:\s*["']?node-modules["']?\s*$/m.test(read(root, '.yarnrc.yml'))) {
		findings.push(
			finding('yarn-linker', '.yarnrc.yml', "Yarn's PnP mode is on.", 'Add "nodeLinker: node-modules".'),
		)
	}
	const manifest = packageSchema.safeParse(readJson(root, 'package.json'))
	if (manifest.success && !(manifest.data.packageManager ?? '').startsWith('yarn@')) {
		findings.push(
			finding(
				'package-manager',
				'package.json',
				'packageManager is not Yarn.',
				'Set "packageManager": "yarn@<version>".',
			),
		)
	}
	findings.push(
		...checkBiomeConfig(
			readJson(root, 'biome.json'),
			exemptPaths(project),
			file => read(root, file),
			repoParts(project),
		),
		...checkSingleBiomeConfig(project.files),
		...checkWorkspaces(project),
		...checkOwners(project),
	)
	for (const [file, source] of COPIES) {
		const own = read(root, file)
		if (!existsSync(path.join(root, file))) {
			findings.push(finding('missing-file', file, 'It is missing.', orSync('Copy it from the archkit template.')))
		} else if (!isSameText(own, readFileSync(path.join(PACKAGE_ROOT, source), 'utf8'))) {
			findings.push(
				finding(
					'copy-differs',
					file,
					"It differs from archkit's copy.",
					orSync(`Copy node_modules/@peax/archkit/${source}.`),
				),
			)
		}
	}
	return [...findings, ...checkGates(root), ...checkInstalledHooks(root), ...checkSkillCopies(root)]
}

function checkOwners({ root, files }: Project): Finding[] {
	const file = CODE_OWNERS.find(one => files.includes(one))
	if (file === undefined) {
		return []
	}
	// Outside git, what the checks read is all that is known.
	return checkCodeOwners(file, read(root, file), [...filesOfGit(root), ...files])
}

/** Copies of the skills from another archkit tell the agent about rules this one no longer has, or lack new ones. */
function checkSkillCopies(root: string): Finding[] {
	const copied = copiedSkillsVersion(root)
	const installed = ownVersionNumber()
	if (copied === null || copied === installed) {
		return []
	}
	return [
		{
			rule: 'setup/skills-outdated',
			file: SKILLS_VERSION_FILE,
			line: 1,
			message: `The skills in .claude are from archkit ${copied}, and this is ${installed}.`,
			fix: 'Run yarn archkit skills.',
		},
	]
}

/** Without this, a new app would go unchecked and the report would still say that everything is fine. */
function checkWorkspaces(project: Project): Finding[] {
	return uncheckedWorkspaces(project).map(folder => ({
		rule: 'setup/unchecked-workspace',
		file: `${folder}/package.json`,
		line: 1,
		message: 'This workspace has no archkit.json, so nothing checks it.',
		fix: 'Add one with its kind. With another stack, list it under "unchecked" in the root archkit.json, with a reason.',
	}))
}

/**
 * The checks only help when something runs them without being asked. Each command is a line of its own: with "|| true"
 * behind it, it would run and change nothing. A hook runs it always, so not inside an "if", and not after an "exit".
 */
function checkGates(root: string): Finding[] {
	const gates = [
		{ file: 'package.json', command: 'husky', pattern: /"(postinstall|prepare)":\s*"[^"]*\bhusky\b/ },
		{
			file: '.husky/commit-msg',
			command: 'yarn commitlint --edit "$1"',
			pattern: /^(?:yarn )?commitlint --edit "?\$1"?\s*(?:#.*)?$/m,
		},
		{
			file: '.husky/pre-commit',
			command: 'yarn archkit verify --fast',
			pattern: /^(?:yarn )?archkit verify(?: --fast)?\s*(?:#.*)?$/m,
		},
		{
			file: WORKFLOW,
			command: 'yarn archkit verify --ci',
			pattern: /^\s*(?:(?:- )?run: )?(?:yarn )?archkit verify --ci\s*(?:#.*)?$/m,
		},
	]
	const missing = gates
		.filter(({ file, pattern }) => !pattern.test(reachedPart(root, file)))
		.map(({ file, command }) =>
			finding('gate-missing', file, `It doesn't run "${command}" on its own.`, 'Put that line back.'),
		)
	if (!/^\s*(?:- )?continue-on-error:(?!\s*false\b)/m.test(read(root, WORKFLOW))) {
		return missing
	}
	return [
		...missing,
		finding('continue-on-error', WORKFLOW, '"continue-on-error" lets a failed check pass.', 'Remove it.'),
	]
}

/**
 * Where a hook ends, also if that depends on something. "set +e" ends it too: a failure no longer stops it. exec replaces
 * the hook, but only as a command of its own, and not in "yarn exec".
 */
const END_OF_HOOK =
	/^[^#\n]*(?:\b(?:exit|return)\b|(?:^|[;&|{]|\b(?:then|do)\b)[ \t]*exec\b|\bset \+(?:\w*e|o errexit)\b)/m

/** What runs in every case: the lines of a hook before it can end. */
function reachedPart(root: string, file: string): string {
	const content = read(root, file)
	return file.startsWith('.husky/') ? (content.split(END_OF_HOOK)[0] ?? '') : content
}

/**
 * Husky connects the hooks while packages are installed, separately for each worktree. One inside the project finds the
 * packages of the project itself, so everything seems to work there while no commit is checked. CI makes no commits, and
 * HUSKY=0 is how a person or an image says that it wants no hooks.
 */
function checkInstalledHooks(root: string): Finding[] {
	if (process.env['HUSKY'] === '0' || process.env['CI'] === 'true') {
		return []
	}
	const result = run(root, 'git', ['rev-parse', '--git-path', 'hooks/pre-commit'])
	if (result.status === 'missing' || result.exitCode !== 0) {
		return []
	}
	if (existsSync(path.resolve(root, result.stdout.trim()))) {
		return []
	}
	return [
		finding(
			'hooks-not-installed',
			'.husky/pre-commit',
			"Git doesn't run the hooks in this checkout.",
			'Run yarn install here.',
		),
	]
}

function checkFallow(project: Project): Finding[] {
	const raw = readJson(project.root, '.fallowrc.json')
	if (raw === null) {
		return [
			finding(
				'missing-file',
				'.fallowrc.json',
				"It is missing or can't be read.",
				orSync('Copy it from the archkit template.'),
			),
		]
	}
	const { config, files } = project
	const hasDomains = config.kind === 'library' && files.some(file => file.startsWith('src/domains/'))
	return [
		...checkFallowConfig(raw, config.kind, exemptPaths(project), partsOf(config)),
		...(hasDomains ? checkLibraryDomains(raw) : []),
	]
}

function read(root: string, file: string): string {
	const full = path.join(root, file)
	return existsSync(full) ? readFileSync(full, 'utf8') : ''
}

function readJson(root: string, file: string): unknown {
	return parseJson(read(root, file))
}

/** What is wrong, as the end of the rule's name, so a reader of --json can tell the findings apart. */
type Problem =
	| 'continue-on-error'
	| 'copy-differs'
	| 'gate-missing'
	| 'hooks-not-installed'
	| 'manifest'
	| 'missing-file'
	| 'node-version'
	| 'package-manager'
	| 'playwright-testdir'
	| 'yarn-linker'

function finding(problem: Problem, file: string, message: string, fix: string): Finding {
	return { rule: `setup/${problem}`, file, line: 1, message, fix }
}
