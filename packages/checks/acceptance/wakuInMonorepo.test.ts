import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, expect, it } from 'vitest'

import { addDomain, commit, failures, generate, removeGenerated, run } from './support/generate.ts'
import { addWakuApp, commitToMain, commitUnchecked, leaveOthers } from './support/monorepo.ts'

afterEach(removeGenerated)

it('keeps one Waku app of a monorepo current, with an older Hono than the backend beside it', () => {
	const root = generate('--monorepo --backend')
	const app = addWakuApp(root, '--waku --database')
	run(root, 'yarn', ['install'])
	run(app, 'yarn', ['run', '-T', 'archkit', 'sync'])
	leaveOthers(root, ['apps/api', 'packages/contracts'])
	addDomain(app, 'waku-database')
	commitUnchecked(root)
	expect(failures(app, 'full')).toEqual([])
	// The build and the browser tests ran. What they leave behind is neither checked nor committed.
	expect(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' })).toBe('')

	const tsconfig = path.join(app, 'tsconfig.json')
	writeFileSync(tsconfig, readFileSync(tsconfig, 'utf8').replace('"strict": true', '"strict": false'))
	expect(failures(app, 'fast')).toContain('setup/typescript tsconfig.json')
	run(app, 'yarn', ['run', '-T', 'archkit', 'sync'])
	expect(failures(app, 'fast')).toEqual([])
	run(root, 'git', ['diff', '--exit-code'])
})

it('a Waku app that a team adds to a monorepo of init passes everything after a sync', () => {
	const root = generate('--monorepo --backend')
	const app = addWakuApp(root, '--waku')
	// Waku works with Hono 4 only, and sherif wants one version everywhere.
	run(root, 'npm', ['pkg', 'set', 'sherif.ignoreDependency[]=hono'])
	run(root, 'yarn', ['archkit', 'sync'])
	run(root, 'yarn', ['install'])
	commitToMain(root)
	addDomain(app, 'waku')
	commit(root, 'feat(order): add order items')
	expect(failures(root, 'full')).toEqual([])
})
