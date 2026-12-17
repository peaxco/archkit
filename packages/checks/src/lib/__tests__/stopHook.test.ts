import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, utimesSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { expect, it } from 'vitest'

import { createFolder } from '../../testing/createProject.ts'

const HOOK = path.resolve(import.meta.dirname, '../../../../../hooks/verifyOnStop.mjs')
const BIN = 'node_modules/.bin/archkit'

/** A project whose archkit is a small script, so only the hook itself is tested. */
function projectWith(script: string): string {
	const root = createFolder({ 'archkit.json': '{}', [BIN]: `#!/bin/sh\n${script}`, '.gitignore': 'node_modules' })
	chmodSync(path.join(root, BIN), 0o755)
	mkdirSync(path.join(root, 'src'))
	spawnSync('git', ['init', '-q'], { cwd: root })
	return root
}

function stop(cwd: string, input: object = {}): unknown {
	const event = { hook_event_name: 'Stop', session_id: path.basename(cwd), cwd, ...input }
	const result = spawnSync('node', [HOOK], { encoding: 'utf8', input: JSON.stringify(event) })
	expect(result).toMatchObject({ status: 0, stderr: '' })
	return result.stdout === '' ? 'silent' : JSON.parse(result.stdout)
}

const ask = (cwd: string) => stop(cwd, { hook_event_name: 'UserPromptSubmit' })

const FAILING = 'echo "FAILED layers"; exit 1'

it('sends Claude back with the findings, also from a folder inside the project', () => {
	const answer = { decision: 'block', reason: expect.stringContaining('FAILED layers') }
	expect(stop(path.join(projectWith(FAILING), 'src'))).toEqual(answer)
})

it('sends Claude back only once, and then tells the person that the checks still fail', () => {
	const answer = { systemMessage: expect.stringContaining('still fails') }
	expect(stop(projectWith(FAILING), { stop_hook_active: true })).toEqual(answer)
	expect(stop(projectWith('exit 0'), { stop_hook_active: true })).toBe('silent')
})

it('lets archkit skip a project that passed', () => {
	const answer = { decision: 'block', reason: expect.stringContaining('verify --fast --if-changed') }
	expect(stop(projectWith('echo ".  FAILED  layers $*"; exit 1'))).toEqual(answer)
})

it('runs an archkit that is older than the plugin without the flag it lacks', () => {
	const old = [
		'case "$*" in',
		`  *--if-changed*) echo "TypeError [ERR_PARSE_ARGS_UNKNOWN_OPTION]: Unknown option '--if-changed'" >&2; exit 1;;`,
		'esac',
		'echo "FAILED layers $*"; exit 1',
	].join('\n')
	expect(stop(projectWith(old))).toEqual({
		decision: 'block',
		reason: expect.stringMatching(/FAILED layers verify --fast\n/),
	})
})

it('tells the person, not Claude, when archkit fails without a report', () => {
	const answer = { systemMessage: expect.stringContaining('Cannot find module') }
	expect(stop(projectWith('echo "Error: Cannot find module zod" >&2; exit 1'))).toEqual(answer)
})

it('tells the person, not Claude, when archkit crashes', () => {
	const answer = { systemMessage: expect.stringContaining('This is a bug in archkit') }
	expect(stop(projectWith('echo "This is a bug in archkit"; exit 3'))).toEqual(answer)
})

it('keeps what it remembers in one folder, and deletes what is older than a week', () => {
	const memory = path.join(os.tmpdir(), 'archkit-hook')
	mkdirSync(memory, { recursive: true })
	const old = path.join(memory, `old-${process.pid}`)
	writeFileSync(old, '')
	utimesSync(old, new Date('2020-01-01'), new Date('2020-01-01'))
	const root = projectWith(FAILING)
	ask(root)
	expect(existsSync(old)).toBe(false)
	expect(existsSync(path.join(memory, path.basename(root)))).toBe(true)
})

it('is silent when everything passes', () => {
	expect(stop(projectWith('exit 0'))).toBe('silent')
})

it('is silent in a project without archkit', () => {
	expect(stop(createFolder({ 'package.json': '{}' }))).toBe('silent')
})

it('is silent after a question about unfinished work', () => {
	const root = projectWith(FAILING)
	expect(ask(root)).toBe('silent')
	expect(stop(root)).toBe('silent')
})

it('checks when an unfinished file was changed again', () => {
	const root = projectWith(FAILING)
	ask(root)
	utimesSync(path.join(root, 'archkit.json'), 1, 1)
	expect(stop(root)).toMatchObject({ decision: 'block' })
})

it('is silent when everything is committed', () => {
	const root = projectWith(FAILING)
	spawnSync('git', ['add', '-A'], { cwd: root })
	const author = ['-c', 'user.name=T', '-c', 'user.email=t@example.com']
	spawnSync('git', [...author, 'commit', '-qm', 'all'], { cwd: root })
	expect(stop(root)).toBe('silent')
})

it('tells the person, not Claude, when archkit itself breaks', () => {
	const answer = { systemMessage: expect.stringContaining('no config') }
	expect(stop(projectWith('echo "no config" >&2; exit 2'))).toEqual(answer)
})

it('checks the worktree that Claude works in, not the project around it', () => {
	const root = projectWith('echo "FAILED in $(basename "$PWD")"; exit 1')
	const copy = path.join(root, '.claude/worktrees/x')
	mkdirSync(copy, { recursive: true })
	writeFileSync(path.join(root, '.gitignore'), 'node_modules\n.claude\n')
	spawnSync('git', ['init', '-q'], { cwd: copy })
	ask(copy)
	writeFileSync(path.join(copy, 'archkit.json'), '{}')
	expect(stop(copy)).toEqual({ decision: 'block', reason: expect.stringContaining('FAILED in x') })
})

it('says so when the packages are not installed', () => {
	const root = createFolder({ 'archkit.json': '{}' })
	spawnSync('git', ['init', '-q'], { cwd: root })
	expect(stop(root)).toEqual({ systemMessage: expect.stringContaining('Run yarn install') })
})
