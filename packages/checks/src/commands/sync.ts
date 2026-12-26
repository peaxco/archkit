import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { hasConfig, loadConfig } from '../lib/config.ts'
import { parseJson } from '../lib/parseJson.ts'
import { loadProject } from '../lib/project.ts'
import { run } from '../lib/run.ts'
import { checkedWorkspaces, repoRoot } from '../lib/workspace.ts'
import { notReachable } from '../utils/notReachable.ts'
import type { Config } from '../lib/config.ts'

import { expectedFiles, libraryFiles, wakuFiles } from './projectFiles.ts'
import { WAKU_IGNORES } from './repoFiles.ts'
import { syncFile } from './syncFiles.ts'
import type { Layout, Library, WakuApp } from './layout.ts'
import type { FileOptions, Outcome, Scope } from './syncFiles.ts'
import type { FilePlan } from './templates.ts'

type Synced = { readonly file: string; readonly outcome: Outcome }

type SyncResult =
	| { readonly status: 'refused'; readonly reason: string }
	| { readonly status: 'synced'; readonly scope: Scope; readonly files: readonly Synced[] }

/**
 * Brings archkit's files up to this version of archkit, as init would write them now. At the top that is the whole
 * repository. Inside a library or a Waku app of a monorepo it is that one alone, so that a team can move to archkit one
 * package at a time.
 */
export function sync(root: string, options: FileOptions): SyncResult {
	const monorepo = repoRoot(root)
	const plan = monorepo === root ? repositoryFiles(root) : workspaceFiles(monorepo, root)
	if (typeof plan === 'string') {
		return refused(plan)
	}
	const scope = monorepo === root ? 'repository' : 'workspace'
	const files = [...plan]
		.map(([file, expected]) => ({ file, outcome: syncFile(root, file, expected, { ...options, scope }) }))
		.filter(({ outcome }) => outcome.kind !== 'same')
	return { status: 'synced', scope, files }
}

function repositoryFiles(root: string): FilePlan | string {
	const layout = layoutOf(root)
	return typeof layout === 'string' ? layout : expectedFiles(layout, nameOf(root))
}

/** Its own files, by their names in its folder. Another app shares files with the root, so it is synced from there. */
function workspaceFiles(monorepo: string, root: string): FilePlan | string {
	const config = hasConfig(root) ? loadConfig(root) : null
	const folder = path.relative(monorepo, root).replaceAll(path.sep, '/')
	const named = (files: FilePlan) =>
		[...files].map(([file, text]) => [path.posix.relative(folder, file), text] as const)
	if (config?.kind === 'library') {
		return new Map(named(libraryFiles(libraryOf(root, config), nameOf(root), folder)))
	}
	if (config?.kind === 'waku') {
		return new Map([...named(wakuFiles(wakuOf(config), nameOf(root), folder)), ...ignoresFor(root)])
	}
	return 'This is a workspace of a monorepo. Run sync at the root of the repository.'
}

/**
 * The root's .gitignore is the team's. Output that it lets through would be linted and committed, so the app ignores that
 * itself.
 */
function ignoresFor(root: string): [string, string][] {
	const isIgnored = (line: string) => {
		const result = run(root, 'git', ['check-ignore', '--quiet', '--', line.replaceAll('*', '.production')])
		return result.status === 'finished' && result.exitCode === 0
	}
	const missing = WAKU_IGNORES.filter(line => !isIgnored(line))
	return missing.length === 0 ? [] : [['.gitignore', `${missing.join('\n')}\n`]]
}

/** What to print, and the exit code: with --check, 1 when something would change. */
export function describeSync(result: SyncResult, { check }: FileOptions): { text: string; exitCode: number } {
	if (result.status === 'refused') {
		return { text: result.reason, exitCode: 2 }
	}
	const lines = result.files.map(({ file, outcome }) => describeOutcome(file, outcome, check))
	const changed = result.files.filter(({ outcome }) => ['added', 'updated', 'commented'].includes(outcome.kind))
	const needsInstall = changed.some(({ outcome }) => outcome.kind === 'updated' && outcome.needsInstall)
	if (changed.length === 0) {
		lines.push("archkit's files are up to date.")
	} else if (!check) {
		const verify = result.scope === 'workspace' ? 'yarn run -T archkit verify' : 'yarn archkit verify'
		lines.push(needsInstall ? `Next: yarn install, then ${verify}` : `Next: ${verify}`)
	}
	return { text: lines.join('\n'), exitCode: check && changed.length > 0 ? 1 : 0 }
}

function describeOutcome(file: string, outcome: Outcome, check: boolean): string {
	const verb = check ? 'would be' : 'was'
	switch (outcome.kind) {
		case 'added':
		case 'updated':
			return `  ${file} ${verb} ${outcome.kind}`
		case 'unreadable':
			return `  ${file} can't be read, so it was left as it is. Fix it, then run sync again.`
		case 'differs':
			return `  ${file} differs from archkit's, and was kept. --overwrite replaces it:\n${outcome.diff}\n`
		case 'commented':
			return `  ${file} has comments, which sync would lose, so it was left as it is. Make these changes by hand:\n${outcome.diff}\n`
		case 'same':
			return `  ${file} is up to date`
		default:
			return notReachable(outcome)
	}
}

/** What init would make here, read from the project's archkit.json files. */
function layoutOf(root: string): Layout | string {
	const config = loadConfig(root)
	switch (config.kind) {
		case 'backend':
			return { kind: 'backend', backend: backendOf(config) }
		case 'frontend':
			return { kind: 'frontend' }
		case 'contracts':
			return 'contracts belongs to a monorepo. Run sync at the root of the repository.'
		case 'waku':
			return { kind: 'waku', ...wakuOf(config) }
		case 'library':
			return { kind: 'library', library: libraryOf(root, config) }
		case 'monorepo':
			return monorepoLayout(root)
		default:
			return notReachable(config)
	}
}

/** init puts the backend in apps/api and the frontend in apps/web. sync knows no other place for an app. */
function monorepoLayout(root: string): Layout | string {
	const app = (folder: string) => (hasConfig(path.join(root, folder)) ? loadConfig(path.join(root, folder)) : null)
	const api = app('apps/api')
	const web = app('apps/web')
	const { libraries, wakuApps } = packagesIn(root)
	const unknown = `so this is not a monorepo as init makes it, and sync only knows those.${oneByOne([...libraries.keys(), ...wakuApps.keys()])}`
	if (api !== null && api.kind !== 'backend') {
		return `apps/api is not a backend, ${unknown}`
	}
	if (web !== null && web.kind !== 'frontend') {
		return `apps/web is not a frontend, ${unknown}`
	}
	if (api === null && web === null) {
		return `Neither apps/api nor apps/web has an archkit.json, ${unknown}`
	}
	return {
		kind: 'monorepo',
		backend: api === null ? null : backendOf(api),
		frontend: web !== null,
		libraries,
		wakuApps,
	}
}

/** What does work in a monorepo that moves to archkit one package at a time. */
function oneByOne(folders: readonly string[]): string {
	return folders.length === 0
		? ''
		: ` Sync each library and Waku app in its own folder: cd <folder> && yarn run -T archkit sync. Here: ${folders.join(', ')}.`
}

/** Wherever they are: init adds libraries to packages/, but a team may keep them elsewhere. */
function packagesIn(root: string) {
	const libraries = new Map<string, Library>()
	const wakuApps = new Map<string, WakuApp>()
	for (const folder of checkedWorkspaces(loadProject(root))) {
		const config = loadConfig(path.join(root, folder))
		if (config.kind === 'library') {
			libraries.set(folder, libraryOf(path.join(root, folder), config))
		} else if (config.kind === 'waku') {
			wakuApps.set(folder, wakuOf(config))
		}
	}
	return { libraries, wakuApps }
}

function libraryOf(folder: string, { runsIn }: Extract<Config, { kind: 'library' }>): Library {
	return { runsIn, domains: existsSync(path.join(folder, 'src/domains')) ? 'some' : 'none' }
}

function wakuOf({ database }: Extract<Config, { kind: 'waku' }>): WakuApp {
	return { database }
}

function backendOf(config: Extract<Config, { kind: 'backend' }>) {
	return { runtime: config.runtime, database: config.database }
}

/** init takes the name from the command line and writes it into package.json. */
function nameOf(root: string): string {
	const file = path.join(root, 'package.json')
	const text = existsSync(file) ? readFileSync(file, 'utf8') : ''
	const manifest = z.looseObject({ name: z.string() }).safeParse(parseJson(text))
	const name = manifest.success ? manifest.data.name.replace(/^@[^/]+\//, '') : ''
	return /^[a-z][a-z0-9-]*$/.test(name) ? name : path.basename(root)
}

function refused(reason: string): SyncResult {
	return { status: 'refused', reason }
}
