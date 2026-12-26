import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { AUTHOR, PACKAGE, run } from './generate.ts'

/**
 * As in a monorepo that moves to archkit one package at a time: only the root's archkit.json is archkit's, and these
 * packages are as the team made them. What is there now is the main branch.
 */
export function leaveOthers(root: string, others: readonly string[]): void {
	for (const folder of others) {
		rmSync(path.join(root, folder, 'archkit.json'))
	}
	const unchecked = others.map(folder => ({ path: folder, reason: 'It moves to archkit later' }))
	writeFileSync(path.join(root, 'archkit.json'), `${JSON.stringify({ kind: 'monorepo', unchecked })}\n`)
	writeFileSync(path.join(root, 'commitlint.config.mjs'), 'export default {}\n')
	commitToMain(root)
}

/** The hooks refuse commits on main, and check a whole repository that may not have moved yet. */
export function commitToMain(root: string): void {
	commitUnchecked(root)
	run(root, 'git', ['branch', '-f', 'main', 'HEAD'])
}

export function commitUnchecked(root: string): void {
	run(root, 'git', ['add', '-A'])
	run(root, 'git', [...AUTHOR, 'commit', '--no-verify', '-qm', 'chore(repo): move a package to archkit'])
}

/** What only the top of a repository has. A workspace gets it from there. */
const REPO_FILES = [
	'.editorconfig',
	'.github',
	'.gitignore',
	'.husky',
	'.nvmrc',
	'.prettierignore',
	'.prettierrc.json',
	'.vscode',
	'.yarnrc.yml',
	'biome-plugins',
	'biome.json',
	'commitlint.config.mjs',
]
const REPO_FIELDS = ['packageManager', 'engines', 'lint-staged']
const REPO_SCRIPTS = ['postinstall', 'verify', 'verify:fast', 'format']
const REPO_TOOLS = [
	'@biomejs/biome',
	'@commitlint/cli',
	'@commitlint/config-conventional',
	'@peax/archkit',
	'husky',
	'lint-staged',
	'prettier',
]

/** apps/site in a monorepo, as a team would move a Waku app of its own to archkit. init makes one only on its own. */
export function addWakuApp(root: string, flags: string): string {
	const app = path.join(root, 'apps/site')
	mkdirSync(app)
	run(app, 'node', [path.join(PACKAGE, 'dist/cli.js'), 'init', ...flags.split(' '), '--name', 'site'])
	for (const file of REPO_FILES) {
		rmSync(path.join(app, file), { recursive: true })
	}
	const file = path.join(app, 'package.json')
	const { scripts, ...manifest } = appSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
	const without = <T>(all: Readonly<Record<string, T>>, names: readonly string[]) =>
		Object.fromEntries(Object.entries(all).filter(([name]) => !names.includes(name)))
	const own = {
		...without(manifest, REPO_FIELDS),
		name: '@demo/site',
		scripts: without(scripts, REPO_SCRIPTS),
		devDependencies: without(manifest.devDependencies, REPO_TOOLS),
	}
	writeFileSync(file, `${JSON.stringify(own, null, '\t')}\n`)
	return app
}

const appSchema = z.looseObject({
	scripts: z.record(z.string(), z.string()),
	devDependencies: z.record(z.string(), z.string()),
})
