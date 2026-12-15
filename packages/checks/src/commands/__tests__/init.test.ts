import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { createFolder } from '../../testing/createProject.ts'
import { init } from '../init.ts'

const start = (root: string, kind: 'backend' | 'monorepo' = 'backend') =>
	init({ root, name: 'demo', kind, runtime: 'node' })

it('starts a project next to files that it does not need', () => {
	const root = createFolder({ 'NOTES.md': 'mine' })
	expect(start(root)).toMatchObject({ status: 'created' })
	expect(existsSync(path.join(root, 'src/main.ts'))).toBe(true)
})

it('replaces nothing: it names the files in the way and writes none', () => {
	const root = createFolder({ '.gitignore': 'mine', 'biome.json': '{}' })
	expect(start(root)).toEqual({
		status: 'refused',
		reason: expect.stringContaining('.gitignore, biome.json'),
	})
	expect(readFileSync(path.join(root, '.gitignore'), 'utf8')).toBe('mine')
	expect(existsSync(path.join(root, 'package.json'))).toBe(false)
})

it('looks inside the apps of a monorepo too', () => {
	const root = createFolder({ 'apps/api/tsconfig.json': '{}' })
	expect(start(root, 'monorepo')).toMatchObject({ reason: expect.stringContaining('apps/api/tsconfig.json') })
	expect(existsSync(path.join(root, 'package.json'))).toBe(false)
})

it('refuses a folder that has code', () => {
	expect(start(createFolder({ 'src/index.ts': '' }))).toMatchObject({ status: 'refused' })
})

it('keeps local secrets out of git, but not the examples', () => {
	const root = createFolder({})
	start(root)
	spawnSync('git', ['init', '-q'], { cwd: root })
	const secret = ['.env', '.env.local', '.env.production', '.dev.vars', '.dev.vars.staging', 'apps/api/.dev.vars']
	const args = ['check-ignore', ...secret, '.env.example', 'apps/web/.env.test']
	expect(spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout.trim().split('\n')).toEqual(secret)
})
