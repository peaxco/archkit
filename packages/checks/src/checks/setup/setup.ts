import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import { toResult } from '../../lib/findings.ts'
import { parseJson } from '../../lib/parseJson.ts'
import type { Project } from '../../lib/project.ts'
import { run } from '../../lib/run.ts'
import { exemptPaths, isRepoRoot, uncheckedWorkspaces } from '../../lib/workspace.ts'
import { BANNED_PACKAGES } from './bannedPackages.ts'
import { checkBiomeConfig, checkSingleBiomeConfig } from './biomeConfig.ts'
import { checkEnvironmentExample } from './environment.ts'
import { checkFallowConfig } from './fallowConfig.ts'
import { checkTypescript } from './typescript.ts'

const MINIMUM_NODE = 24

const WORKFLOW = '.github/workflows/verify.yml'

const packageSchema = z.looseObject({
	packageManager: z.string().optional(),
	dependencies: z.record(z.string(), z.string()).default({}),
	devDependencies: z.record(z.string(), z.string()).default({}),
})

export function setup(project: Project): CheckResult {
	const { root, config } = project
	const findings = [...checkPackages(root)]
	if (isRepoRoot(root)) findings.push(...checkRepo(project))
	if (config.kind !== 'monorepo') {
		findings.push(...checkTypescript(project), ...checkFallow(project))
	}
	if (config.kind === 'backend' || config.kind === 'frontend') findings.push(...checkEnvironmentExample(root))
	if (config.kind === 'frontend') findings.push(...checkPlaywright(root))
	return toResult('setup', findings)
}

/** With testDir: 'src', fallow takes all of src for test files and quietly stops checking it. */
function checkPlaywright(root: string): Finding[] {
	if (!/\btestDir\b/.test(read(root, 'playwright.config.ts'))) return []
	return [
		finding(
			'playwright.config.ts',
			'testDir makes fallow treat that whole folder as tests and stop checking it.',
			"Remove it and use testMatch: 'src/**/__tests__/*.e2e.ts'.",
		),
	]
}

function checkPackages(root: string): Finding[] {
	const parsed = packageSchema.safeParse(readJson(root, 'package.json'))
	if (!parsed.success) return [finding('package.json', "It can't be read.", 'Add a valid package.json.')]
	const { dependencies, devDependencies } = parsed.data
	return Object.keys({ ...dependencies, ...devDependencies }).flatMap(name => {
		const instead = name.startsWith('eslint-') ? 'Biome' : BANNED_PACKAGES[name]
		return instead === undefined ? [] : [finding('package.json', `"${name}" is not used here.`, `Use ${instead}.`)]
	})
}

function checkRepo(project: Project): Finding[] {
	const { root } = project
	const findings: Finding[] = []
	const node = Number.parseInt(read(root, '.nvmrc').replace(/^v/, ''), 10)
	if (!(node >= MINIMUM_NODE))
		findings.push(
			finding('.nvmrc', `It must ask for Node ${MINIMUM_NODE} or newer.`, `Write ${MINIMUM_NODE} in it.`),
		)
	if (!/^nodeLinker:\s*["']?node-modules["']?\s*$/m.test(read(root, '.yarnrc.yml'))) {
		findings.push(finding('.yarnrc.yml', "Yarn's PnP mode is on.", 'Add "nodeLinker: node-modules".'))
	}
	const manager = packageSchema.safeParse(readJson(root, 'package.json')).data?.packageManager ?? ''
	if (!manager.startsWith('yarn@'))
		findings.push(finding('package.json', 'packageManager is not Yarn.', 'Set "packageManager": "yarn@<version>".'))
	findings.push(
		...checkBiomeConfig(readJson(root, 'biome.json'), exemptPaths(project)),
		...checkSingleBiomeConfig(project.files),
		...checkWorkspaces(project),
	)
	for (const file of ['commitlint.config.mjs', '.prettierrc.json']) {
		if (!existsSync(path.join(root, file)))
			findings.push(finding(file, 'It is missing.', 'Copy it from the archkit template.'))
	}
	return [...findings, ...checkGates(root), ...checkInstalledHooks(root)]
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
		.map(({ file, command }) => finding(file, `It doesn't run "${command}" on its own.`, 'Put that line back.'))
	if (!/^\s*(?:- )?continue-on-error:(?!\s*false\b)/m.test(read(root, WORKFLOW))) return missing
	return [...missing, finding(WORKFLOW, '"continue-on-error" lets a failed check pass.', 'Remove it.')]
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
	if (process.env['HUSKY'] === '0' || process.env['CI'] === 'true') return []
	const result = run(root, 'git', ['rev-parse', '--git-path', 'hooks/pre-commit'])
	if (result.status === 'missing' || result.exitCode !== 0) return []
	if (existsSync(path.resolve(root, result.stdout.trim()))) return []
	return [finding('.husky/pre-commit', "Git doesn't run the hooks in this checkout.", 'Run yarn install here.')]
}

function checkFallow(project: Project): Finding[] {
	const raw = readJson(project.root, '.fallowrc.json')
	if (raw === null)
		return [finding('.fallowrc.json', "It is missing or can't be read.", 'Copy it from the archkit template.')]
	return checkFallowConfig(raw, project.config.kind, exemptPaths(project))
}

function read(root: string, file: string): string {
	const full = path.join(root, file)
	return existsSync(full) ? readFileSync(full, 'utf8') : ''
}

function readJson(root: string, file: string): unknown {
	return parseJson(read(root, file))
}

function finding(file: string, message: string, fix: string): Finding {
	return { rule: 'setup/config', file, line: 1, message, fix }
}
