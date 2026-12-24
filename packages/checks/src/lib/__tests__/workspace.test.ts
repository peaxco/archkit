import path from 'node:path'

import { expect, it } from 'vitest'

import { createFolder, createProject } from '../../testing/createProject.ts'
import { checkedWorkspaces, exemptPaths, isRepoRoot, uncheckedWorkspaces } from '../workspace.ts'

const FILES = {
	'package.json': '{ "workspaces": ["apps/*", "tools"] }',
	'apps/api/package.json': '{}',
	'apps/api/archkit.json':
		'{ "kind": "frontend", "extraGenerated": [{ "path": "src/vendor/**", "reason": "Copied from upstream" }] }',
	'apps/admin/package.json': '{}',
	'apps/admin/node_modules/x/package.json': '{}',
	'apps/notes/README.md': '',
	'tools/package.json': '{}',
}

it('finds the workspaces that no check looks at', () => {
	const project = createProject({ kind: 'monorepo' }, FILES)
	expect(checkedWorkspaces(project)).toEqual(['apps/api'])
	expect(uncheckedWorkspaces(project)).toEqual(['apps/admin', 'tools'])
})

it('leaves out a workspace that is listed with a reason', () => {
	const unchecked = [{ path: 'tools', reason: 'Written in Python' }]
	expect(uncheckedWorkspaces(createProject({ kind: 'monorepo', unchecked }, FILES))).toEqual(['apps/admin'])
})

it('knows the generated code of every workspace', () => {
	expect(exemptPaths(createProject({ kind: 'monorepo' }, FILES))).toEqual(['apps/api/src/vendor/**'])
})

it('takes a worktree inside a monorepo for a repository, and its apps for workspaces', () => {
	const monorepo = '{ "kind": "monorepo" }'
	const app = '{ "kind": "frontend" }'
	const copy = '.claude/worktrees/x'
	const root = createFolder({
		'archkit.json': monorepo,
		'.git/HEAD': '',
		'apps/web/archkit.json': app,
		[`${copy}/archkit.json`]: monorepo,
		[`${copy}/.git`]: 'gitdir: elsewhere',
		[`${copy}/apps/web/archkit.json`]: app,
	})
	const isRoot = (folder: string) => isRepoRoot(path.join(root, folder))
	expect(['.', 'apps/web', copy, `${copy}/apps/web`].map(isRoot)).toEqual([true, false, true, false])
})

it('finds no workspaces, instead of crashing, when package.json is not JSON', () => {
	const project = createProject({ kind: 'monorepo' }, { ...FILES, 'package.json': '{ "workspaces": [' })
	expect(uncheckedWorkspaces(project)).toEqual([])
})

it('reads workspaces that are written with ./ in front', () => {
	const files = { ...FILES, 'package.json': '{ "workspaces": ["./apps/*", "./tools/", "!./apps/admin"] }' }
	expect(uncheckedWorkspaces(createProject({ kind: 'monorepo' }, files))).toEqual(['tools'])
})
