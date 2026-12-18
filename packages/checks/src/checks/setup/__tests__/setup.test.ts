import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it, onTestFinished, vi } from 'vitest'

import { PACKAGE_ROOT } from '../../../lib/ownFiles.ts'
import { deepMerge, sharedBiome, sharedPlugins } from '../../../lib/sharedConfigs.ts'
import { BACKEND, createProject, FRONTEND } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { setup } from '../setup.ts'

const problems = (config: object, files: Readonly<Record<string, string>>, file: string) => {
	const result = setup(createProject(config, files))
	if (result.status !== 'failed') {
		return []
	}
	return result.findings.filter(finding => finding.file === file).map(({ message }) => message)
}

const packages = (extra: object) =>
	JSON.stringify({ packageManager: 'yarn@4.18.0', scripts: { postinstall: 'husky' }, ...extra })

it("says that package.json can't be read, and nothing about what it would hold", () => {
	const broken = '{ "scripts": { "postinstall": "husky" }, broken'
	expect(problems(BACKEND, { 'package.json': broken }, 'package.json')).toEqual(["It can't be read."])
})

it.each([
	['22', 1],
	['v24.1.0', 0],
	['26', 0],
])('with .nvmrc %s finds %i problems', (version, count) => {
	expect(problems(BACKEND, { '.nvmrc': version }, '.nvmrc')).toHaveLength(count)
})

it("wants Yarn's PnP mode off", () => {
	expect(problems(BACKEND, { '.yarnrc.yml': 'nodeLinker: pnp\n' }, '.yarnrc.yml')).toHaveLength(1)
	expect(problems(BACKEND, { '.yarnrc.yml': 'nodeLinker: node-modules\n' }, '.yarnrc.yml')).toEqual([])
})

it('wants a schema for the environment in each app', () => {
	expect(problems(BACKEND, {}, 'src/env.ts')).toEqual(['There is no src/env.ts.'])
	expect(problems({ kind: 'contracts' }, {}, 'src/env.ts')).toEqual([])
})

it('refuses testDir, because fallow would then skip the code in that folder', () => {
	const files = { 'playwright.config.ts': "export default { testDir: 'src' }" }
	expect(problems(FRONTEND, files, 'playwright.config.ts')).toHaveLength(1)
})

it.each([
	[
		'.husky/pre-commit',
		'yarn lint-staged\nyarn archkit verify --fast\n',
		'yarn lint-staged\n# yarn archkit verify --fast\n',
	],
	['.husky/commit-msg', 'yarn commitlint --edit "$1"\n', ''],
	['.github/workflows/verify.yml', '- run: yarn archkit verify --ci', '- run: yarn archkit verify'],
	['package.json', packages({}), packages({ scripts: {} })],
])('notices when %s no longer runs its check', (file, good, bad) => {
	expect(problems(BACKEND, { [file]: good }, file)).toEqual([])
	expect(problems(BACKEND, { [file]: bad }, file)).toHaveLength(1)
})

it('notices a rule that biome.json switches off, and a workspace without checks', () => {
	const off = { linter: { rules: { suspicious: { noExplicitAny: 'off' } } } }
	const biome = JSON.stringify(deepMerge({ root: true, ...sharedBiome() }, off))
	const plugins = [...sharedPlugins()].map(([name, text]) => [`biome-plugins/${name}`, text])
	const files = {
		...Object.fromEntries(plugins),
		'biome.json': biome,
		'package.json': packages({ workspaces: ['apps/*'] }),
		'apps/a/package.json': '{}',
	}
	expect(problems({ kind: 'monorepo' }, files, 'biome.json')).toHaveLength(1)
	expect(problems({ kind: 'monorepo' }, files, 'apps/a/package.json')).toHaveLength(1)
})

it('notices a checkout where the hooks were never installed', () => {
	const { project, git, write } = createRepository(BACKEND, { '.husky/pre-commit': 'yarn archkit verify --fast\n' })
	const hooks = () => {
		const result = setup(project)
		return result.status === 'failed' ? result.findings.filter(({ file }) => file === '.husky/pre-commit') : []
	}
	onTestFinished(() => {
		vi.unstubAllEnvs()
	})
	vi.stubEnv('CI', undefined)
	vi.stubEnv('HUSKY', undefined)
	git('config', 'core.hooksPath', '.husky/_')
	expect(hooks()).toMatchObject([{ message: "Git doesn't run the hooks in this checkout." }])
	vi.stubEnv('HUSKY', '0')
	expect(hooks()).toEqual([])
	vi.stubEnv('HUSKY', undefined)
	vi.stubEnv('CI', 'true')
	expect(hooks()).toEqual([])
	vi.stubEnv('CI', undefined)
	mkdirSync(path.join(project.root, '.husky/_'))
	write('.husky/_/pre-commit', '')
	expect(hooks()).toEqual([])
})

const VERIFY = 'yarn archkit verify'

it.each([
	['.husky/pre-commit', `${VERIFY} --fast || true\n`],
	['.husky/pre-commit', `${VERIFY} --fast; exit 0\n`],
	['.husky/pre-commit', `exit 0\n${VERIFY} --fast\n`],
	['.husky/pre-commit', `[ -n "$SKIP" ] && exit 0\n${VERIFY} --fast\n`],
	['.husky/pre-commit', `if [ -z "$SKIP" ]; then\n  ${VERIFY} --fast\nfi\n`],
	['.husky/pre-commit', `exec yarn lint\n${VERIFY} --fast\n`],
	['.husky/pre-commit', `set +e\n${VERIFY} --fast\necho done\n`],
	['.husky/commit-msg', 'yarn commitlint --edit "$1" || true\n'],
	['.github/workflows/verify.yml', `- run: ${VERIFY} --ci || true\n`],
	['.github/workflows/verify.yml', `- run: ${VERIFY} --ci\n  continue-on-error: true\n`],
])('notices that %s ignores a failure: %j', (file, content) => {
	expect(problems(BACKEND, { [file]: content }, file)).toHaveLength(1)
})

it.each([
	`# exit codes matter here\n${VERIFY} --fast\nexit 0\n`,
	`yarn exec echo start\n${VERIFY} --fast\n`,
	`set -e\n${VERIFY} --fast\n`,
])('accepts a hook that always gets to the check: %j', content => {
	expect(problems(BACKEND, { '.husky/pre-commit': content }, '.husky/pre-commit')).toEqual([])
})

it('accepts the command in a step with more lines', () => {
	const file = '.github/workflows/verify.yml'
	const content = `- run: |\n      echo start\n      ${VERIFY} --ci # everything\n  continue-on-error: false\n`
	expect(problems(BACKEND, { [file]: content }, file)).toEqual([])
})

it("notices copies of the skills from another version of archkit, and copies of archkit's configs that differ", () => {
	const files = { '.claude/archkit/VERSION': '0.0.1\n', '.prettierrc.json': '{}\n' }
	expect(problems(FRONTEND, files, '.claude/archkit/VERSION')).toEqual([
		expect.stringContaining('from archkit 0.0.1'),
	])
	expect(problems(FRONTEND, files, '.prettierrc.json')).toEqual(["It differs from archkit's copy."])
})

it("takes a copy of archkit's config with Windows line endings for the same file", () => {
	const own = readFileSync(path.join(PACKAGE_ROOT, 'configs/commitlint.mjs'), 'utf8')
	const files = { 'commitlint.config.mjs': own.replaceAll('\n', '\r\n') }
	expect(problems(FRONTEND, files, 'commitlint.config.mjs')).toEqual([])
})
