import { lstatSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { CONFIG_FILE, hasServer, loadConfig, MIGRATIONS } from './config.ts'
import { run } from './run.ts'
import type { Config } from './config.ts'

export type Project = {
	readonly root: string
	readonly config: Config
	/** Every file that git doesn't ignore, relative to the root, with forward slashes. */
	readonly files: readonly string[]
}

export const IGNORED_FOLDERS = new Set([
	'node_modules',
	'dist',
	'coverage',
	'.git',
	'.fallow',
	'.yarn',
	'.wrangler',
	'.vercel',
	'test-results',
	'playwright-report',
])

export function loadProject(root: string): Project {
	return { root, config: loadConfig(root), files: projectFiles(root) }
}

/**
 * Ignored files aren't part of the project, such as another checkout in .claude/worktrees. Without git, or in a folder
 * that git ignores as a whole, everything on disk counts: an empty list would make every check pass.
 */
function projectFiles(root: string): string[] {
	const listed = filesOfGit(root)
	if (!listed.includes(CONFIG_FILE)) {
		return listFiles(root)
	}
	return listed.filter(file => !file.split('/').some(part => IGNORED_FOLDERS.has(part))).sort()
}

/** Everything that git has or would add, also in folders that no check reads, such as .yarn/releases. Empty without git. */
export function filesOfGit(root: string): string[] {
	const args = ['ls-files', '--cached', '--others', '--exclude-standard', '-z']
	// During a commit this names a temporary index, relative to another folder.
	const result = run(root, 'git', args, { GIT_INDEX_FILE: undefined })
	const listed = result.status === 'finished' && result.exitCode === 0 ? result.stdout.split('\0') : []
	return [...new Set(listed)].filter(file => file !== '' && isFile(path.join(root, file)))
}

/** git also lists deleted files, links and other repositories inside this one. */
function isFile(file: string): boolean {
	return lstatSync(file, { throwIfNoEntry: false })?.isFile() ?? false
}

/** Everything on disk. */
export function listFiles(root: string): string[] {
	const found: string[] = []
	const walk = (folder: string) => {
		for (const entry of readdirSync(path.join(root, folder), { withFileTypes: true })) {
			if (IGNORED_FOLDERS.has(entry.name)) {
				continue
			}
			const child = path.posix.join(folder, entry.name)
			if (entry.isDirectory()) {
				walk(child)
			} else if (entry.isFile()) {
				found.push(child)
			}
		}
	}
	walk('')
	return found.sort()
}

export function isGenerated(config: Config, file: string): boolean {
	if (file.split('/').includes('generated') || /\.gen\.tsx?$/.test(file)) {
		return true
	}
	if (hasServer(config.kind) && file.startsWith(`${MIGRATIONS}/`)) {
		return true
	}
	return config.extraGenerated.some(({ path: glob }) => path.matchesGlob(file, glob))
}

/** TypeScript the rules apply to: in src/, written by hand. */
export function sourceFiles(project: Project): string[] {
	return project.files.filter(
		file => file.startsWith('src/') && /\.tsx?$/.test(file) && !isGenerated(project.config, file),
	)
}

export function isTestFile(file: string): boolean {
	return file.includes('/__tests__/')
}

/** Also the helpers of tests. */
export function isForTests(file: string): boolean {
	return isTestFile(file) || file.startsWith('src/testing/')
}

/** A page of Storybook, which can also run as a test in a real browser. */
export function isStory(file: string): boolean {
	return /\.stories\.tsx?$/.test(file)
}

const TOOL_SETTING = /^(?:\.storybook\/.+|[^/]+\.config\.[cm]?[jt]s|vitest\.setup\.[cm]?[jt]sx?)$/

/** Tells a tool how to work, so no unit test is there for it. Only at the top of a project or in .storybook/, never in src/. */
export function isToolSetting(file: string): boolean {
	return TOOL_SETTING.test(file)
}
