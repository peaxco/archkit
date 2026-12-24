import { existsSync, globSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { hasConfig, loadConfig } from './config.ts'
import { parseJson } from './parseJson.ts'
import { partsOf } from './sharedConfigs.ts'
import type { Project } from './project.ts'
import type { Part } from './sharedConfigs.ts'

const manifestSchema = z.looseObject({
	workspaces: z
		.union([z.array(z.string()), z.looseObject({ packages: z.array(z.string()) }).transform(one => one.packages)])
		.default([]),
})

/**
 * The monorepo this project belongs to, or the project itself. Repo-wide checks run only there. It never looks outside the
 * git checkout: another worktree inside a monorepo is a monorepo of its own, not a workspace.
 */
function repoRoot(root: string): string {
	for (let folder = root; !isCheckout(folder) && folder !== path.dirname(folder); ) {
		folder = path.dirname(folder)
		if (hasConfig(folder) && loadConfig(folder).kind === 'monorepo') {
			return folder
		}
	}
	return root
}

/** .git is a folder, or a file in a linked worktree. */
function isCheckout(folder: string): boolean {
	return existsSync(path.join(folder, '.git'))
}

export function isRepoRoot(root: string): boolean {
	return repoRoot(root) === root
}

/** Folders inside a monorepo with their own archkit.json, relative to its root. */
export function checkedWorkspaces({ config, files }: Project): string[] {
	if (config.kind !== 'monorepo') {
		return []
	}
	return files.filter(file => file.endsWith('/archkit.json')).map(file => path.posix.dirname(file))
}

/** The parts of archkit's configs that the repository's root configs have: those of every app in it. */
export function repoParts(project: Project): Part[] {
	const configs =
		project.config.kind === 'monorepo'
			? checkedWorkspaces(project).map(folder => loadConfig(path.join(project.root, folder)))
			: [project.config]
	return [...new Set(configs.flatMap(config => partsOf(config)))]
}

/** Every workspace of a monorepo, whether archkit checks it or not, relative to its root. */
export function workspaceFolders(root: string): string[] {
	const manifest = path.join(root, 'package.json')
	if (!existsSync(manifest)) {
		return []
	}
	// A package.json that can't be read is reported by setup. Here it only means that no workspace can be found.
	const parsed = manifestSchema.safeParse(parseJson(readFileSync(manifest, 'utf8')))
	// "./packages/*" and "packages/*/" mean the same as "packages/*".
	const patterns = (parsed.data?.workspaces ?? []).map(pattern =>
		pattern.replace(/^(!?)\.\//, '$1').replace(/\/$/, ''),
	)
	// Yarn leaves out what a pattern with "!" in front names.
	const left = patterns.filter(pattern => pattern.startsWith('!')).map(pattern => pattern.slice(1))
	return globSync(
		patterns.filter(pattern => !pattern.startsWith('!')).map(pattern => `${pattern}/package.json`),
		{ cwd: root, exclude: ['**/node_modules'] },
	)
		.map(file => path.dirname(file).replaceAll(path.sep, '/'))
		.filter(folder => !left.some(pattern => path.matchesGlob(folder, pattern)))
		.sort()
}

/** Folders that Yarn installs, but that no check looks at. */
export function uncheckedWorkspaces({ root, config }: Project): string[] {
	if (config.kind !== 'monorepo') {
		return []
	}
	const excused = new Set(config.unchecked.map(exemption => exemption.path))
	return workspaceFolders(root).filter(folder => !hasConfig(path.join(root, folder)) && !excused.has(folder))
}

/** Generated paths of the project, and in a monorepo those of its workspaces, relative to its root. */
export function exemptPaths(project: Project): string[] {
	const own = project.config.extraGenerated.map(exemption => exemption.path)
	const nested = checkedWorkspaces(project).flatMap(folder =>
		loadConfig(path.join(project.root, folder)).extraGenerated.map(exemption => `${folder}/${exemption.path}`),
	)
	return [...own, ...nested]
}
