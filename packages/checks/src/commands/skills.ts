import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { loadConfig } from '../lib/config.ts'
import { claudeFolder, ownVersionNumber } from '../lib/ownFiles.ts'
import { listFiles, loadProject } from '../lib/project.ts'
import { checkedWorkspaces, isRepoRoot } from '../lib/workspace.ts'

/** Where a project keeps the copies. Claude Code reads skills from .claude/skills. */
const SKILLS = '.claude/skills'
const OWN = '.claude/archkit'
export const SKILLS_VERSION_FILE = `${OWN}/VERSION`

const EVERY_PROJECT = ['archkit-test-reviewer', 'archkit-code-review']
const BY_KIND = {
	backend: 'archkit-hono-architecture',
	frontend: 'archkit-react-architecture',
	waku: 'archkit-waku-architecture',
} as const

const REPOSITORY = 'https://github.com/peaxco/archkit'

/** How the skills name the plugin's folder: a variable Claude Code fills in, written out here in two parts for linters. */
const PLUGIN_ROOT = ['$', '{CLAUDE_PLUGIN_ROOT}'].join('')

type SkillsResult =
	| { readonly status: 'refused'; readonly reason: string }
	| { readonly status: 'copied'; readonly skills: readonly string[]; readonly changed: readonly string[] }

/**
 * Copies archkit's skills, and the rules they link to, into the project, for agents that read a project's
 * .claude/skills but load no plugins. Links point at the copies; examples at this version on GitHub.
 */
export function copySkills(root: string, { check }: { readonly check: boolean }): SkillsResult {
	if (!isRepoRoot(root)) {
		return { status: 'refused', reason: 'Run it at the root of the repository, where .claude is.' }
	}
	const skills = skillsFor(root)
	if (skills.length === 0) {
		return {
			status: 'refused',
			reason: 'This project has no app or library, so no skill is about it.',
		}
	}
	const wanted = plan(skills)
	const present = new Map(presentCopies(root).map(file => [file, readFileSync(path.join(root, file), 'utf8')]))
	const changed = [
		...[...wanted].filter(([file, text]) => present.get(file) !== text).map(([file]) => file),
		...[...present.keys()].filter(file => !wanted.has(file)),
	].sort()
	if (!check && changed.length > 0) {
		rmSync(path.join(root, OWN), { recursive: true, force: true })
		for (const folder of ownSkillFolders(root)) {
			rmSync(path.join(root, SKILLS, folder), { recursive: true, force: true })
		}
		for (const [file, text] of wanted) {
			mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
			writeFileSync(path.join(root, file), text)
		}
	}
	return { status: 'copied', skills, changed }
}

/** The architecture skill of each app, and the reviewers. A library has rules, but no architecture of its own. */
function skillsFor(root: string): string[] {
	const project = loadProject(root)
	const kinds =
		project.config.kind === 'monorepo'
			? checkedWorkspaces(project).map(folder => loadConfig(path.join(root, folder)).kind)
			: [project.config.kind]
	const architecture = Object.entries(BY_KIND)
		.filter(([kind]) => kinds.some(one => one === kind))
		.map(([, skill]) => skill)
	return architecture.length === 0 && !kinds.includes('library') ? [] : [...architecture, ...EVERY_PROJECT]
}

/** Each file of the copies, relative to the project, with its links rewritten. */
function plan(skills: readonly string[]): Map<string, string> {
	const source = claudeFolder()
	const version = ownVersionNumber()
	const files = new Map<string, string>()
	const add = (from: string, to: string) => {
		for (const file of listFiles(from)) {
			const text = readFileSync(path.join(from, file), 'utf8')
			files.set(path.posix.join(to, file), file.endsWith('.md') ? relinked(text, version) : text)
		}
	}
	for (const skill of skills) {
		add(path.join(source, 'skills', skill), `${SKILLS}/${skill}`)
	}
	add(path.join(source, 'rules'), `${OWN}/rules`)
	files.set(SKILLS_VERSION_FILE, `${version}\n`)
	return files
}

/** The plugin's links become the copies' paths, and the examples a link to this version's tag. */
function relinked(text: string, version: string): string {
	return text
		.replaceAll(`${PLUGIN_ROOT}/rules/`, `${OWN}/rules/`)
		.replaceAll(`${PLUGIN_ROOT}/skills/`, `${SKILLS}/`)
		.replaceAll(`${PLUGIN_ROOT}/examples/`, `${REPOSITORY}/tree/v${version}/examples/`)
}

function ownSkillFolders(root: string): string[] {
	const folder = path.join(root, SKILLS)
	return existsSync(folder) ? readdirSync(folder).filter(name => name.startsWith('archkit-')) : []
}

/** Copies that are there now, from this or an earlier version. */
function presentCopies(root: string): string[] {
	const under = (folder: string) =>
		existsSync(path.join(root, folder)) ? listFiles(path.join(root, folder)).map(file => `${folder}/${file}`) : []
	return [...ownSkillFolders(root).flatMap(name => under(`${SKILLS}/${name}`)), ...under(OWN)]
}

/** The version of the copies, or null when the project has none. */
export function copiedSkillsVersion(root: string): string | null {
	const file = path.join(root, SKILLS_VERSION_FILE)
	return existsSync(file) ? readFileSync(file, 'utf8').trim() : null
}

export function describeSkills(result: SkillsResult, { check }: { readonly check: boolean }) {
	if (result.status === 'refused') {
		return { text: result.reason, exitCode: 2 }
	}
	const copied = `Skills: ${result.skills.join(', ')}.`
	if (result.changed.length === 0) {
		return { text: `${copied} The copies are up to date.`, exitCode: 0 }
	}
	const files = result.changed.map(file => `  ${file}`).join('\n')
	return check
		? { text: `${copied} These copies differ from this archkit's:\n${files}`, exitCode: 1 }
		: { text: `${copied} Copied into .claude:\n${files}`, exitCode: 0 }
}
