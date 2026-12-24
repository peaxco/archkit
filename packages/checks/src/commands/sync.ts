import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { hasConfig, loadConfig } from '../lib/config.ts'
import { parseJson } from '../lib/parseJson.ts'
import { isRepoRoot } from '../lib/workspace.ts'
import { notReachable } from '../utils/notReachable.ts'
import type { Config } from '../lib/config.ts'

import { expectedFiles } from './init.ts'
import { syncFile } from './syncFiles.ts'
import type { Layout } from './init.ts'
import type { FileOptions, Outcome } from './syncFiles.ts'

type Synced = { readonly file: string; readonly outcome: Outcome }

type SyncResult =
	| { readonly status: 'refused'; readonly reason: string }
	| { readonly status: 'synced'; readonly files: readonly Synced[] }

/** Brings archkit's files in a project up to this version of archkit, as init would write them now. */
export function sync(root: string, options: FileOptions): SyncResult {
	if (!isRepoRoot(root)) {
		return refused('This is a workspace of a monorepo. Run sync at the root of the repository.')
	}
	const layout = layoutOf(root)
	if (typeof layout === 'string') {
		return refused(layout)
	}
	const files = [...expectedFiles(layout, nameOf(root))]
		.map(([file, expected]) => ({ file, outcome: syncFile(root, file, expected, options) }))
		.filter(({ outcome }) => outcome.kind !== 'same')
	return { status: 'synced', files }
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
		lines.push(needsInstall ? 'Next: yarn install, then yarn archkit verify' : 'Next: yarn archkit verify')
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
		case 'library':
			return 'sync does not know libraries yet. Compare the configs with those of another package.'
		case 'monorepo':
			return monorepoLayout(root)
		default:
			return notReachable(config)
	}
}

/** init puts the backend in apps/api and the frontend in apps/web. sync knows no other layout. */
function monorepoLayout(root: string): Layout | string {
	const app = (folder: string) => (hasConfig(path.join(root, folder)) ? loadConfig(path.join(root, folder)) : null)
	const api = app('apps/api')
	const web = app('apps/web')
	const unknown = 'so this is not a monorepo as init makes it, and sync only knows those.'
	if (api !== null && api.kind !== 'backend') {
		return `apps/api is not a backend, ${unknown}`
	}
	if (web !== null && web.kind !== 'frontend') {
		return `apps/web is not a frontend, ${unknown}`
	}
	if (api === null && web === null) {
		return `Neither apps/api nor apps/web has an archkit.json, ${unknown}`
	}
	return { kind: 'monorepo', backend: api === null ? null : backendOf(api), frontend: web !== null }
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
