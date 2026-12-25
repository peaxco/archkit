import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { run } from '../lib/run.ts'
import type { Project } from '../lib/project.ts'

import { createProject } from './createProject.ts'

type Repository = {
	readonly project: Project
	readonly git: (...args: string[]) => void
	readonly write: (file: string, content: string) => void
	readonly commit: () => void
}

/** A project with one commit on main. */
export function createRepository(config: object, files: Readonly<Record<string, string>>): Repository {
	const project = createProject(config, files)
	const git = (...args: string[]) => {
		// The tests also run in a commit hook, which names the index of archkit's own repository.
		const env = { GIT_INDEX_FILE: undefined }
		const result = run(project.root, 'git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], env)
		if (result.status === 'missing' || result.exitCode !== 0) {
			throw new Error(`git ${args.join(' ')} failed`)
		}
	}
	const commit = () => {
		git('add', '-A')
		git('commit', '-qm', 'change')
	}
	git('init', '-q', '-b', 'main')
	commit()
	const write = (file: string, content: string) => {
		const target = path.join(project.root, file)
		mkdirSync(path.dirname(target), { recursive: true })
		writeFileSync(target, content)
	}
	return { project, git, commit, write }
}
