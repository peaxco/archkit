import { spawnSync } from 'node:child_process'
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from 'node:fs'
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

function stop(cwd: string, input: object = {}, env: Readonly<Record<string, string>> = {}): unknown {
	const event = { hook_event_name: 'Stop', session_id: path.basename(cwd), cwd, ...input }
	const result = spawnSync('node', [HOOK], {
		encoding: 'utf8',
		input: JSON.stringify(event),
		env: { ...process.env, ...env },
	})
	expect(result).toMatchObject({ status: 0, stderr: '' })
	return result.stdout === '' ? 'silent' : JSON.parse(result.stdout)
}

const ask = (cwd: string, env: Readonly<Record<string, string>> = {}) =>
	stop(cwd, { hook_event_name: 'UserPromptSubmit' }, env)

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
	const memory = path.join(os.tmpdir(), `archkit-hook-${process.getuid?.()}`)
	mkdirSync(memory, { recursive: true, mode: 0o700 })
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

/** Makes the hook see one file as made by another user, which a test can't do for real. */
function ownedByAnother(file: string, by: 'statSync' | 'lstatSync'): Record<string, string> {
	const code = `
		import fs, { existsSync } from 'node:fs'
		import { syncBuiltinESMExports } from 'node:module'
		const real = fs.${by}
		fs.${by} = (file, ...rest) => {
			const stats = real(file, ...rest)
			if (file === ${JSON.stringify(file)} && stats !== undefined) stats.uid += 1
			return stats
		}
		syncBuiltinESMExports()`
	return { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(code)}` }
}

/** A project without packages, in a folder that has an archkit in its node_modules. */
function projectBeside(script: string): { shared: string; root: string } {
	const shared = createFolder({ [BIN]: `#!/bin/sh\n${script}`, 'project/archkit.json': '{}' })
	chmodSync(path.join(shared, BIN), 0o755)
	const root = path.join(shared, 'project')
	spawnSync('git', ['init', '-q'], { cwd: root })
	return { shared, root }
}

const NOT_INSTALLED = { systemMessage: expect.stringContaining('Run yarn install') }
const PLACES = ['node_modules', 'node_modules/.bin', BIN]

it('runs an archkit around the project when only this user can change it', () => {
	expect(stop(projectBeside(FAILING).root)).toMatchObject({ decision: 'block' })
})

it.each(PLACES)('passes over an archkit around the project when anyone can write to its %s', place => {
	const { shared, root } = projectBeside('touch ran')
	chmodSync(path.join(shared, place), 0o777)
	expect(stop(root)).toEqual(NOT_INSTALLED)
	expect(existsSync(path.join(root, 'ran'))).toBe(false)
})

it.each(PLACES.flatMap(place => [[place, 'statSync'] as const, [place, 'lstatSync'] as const]))(
	'passes over an archkit around the project when another user owns its %s, by %s',
	(place, by) => {
		const { shared, root } = projectBeside('touch ran')
		expect(stop(root, {}, ownedByAnother(path.join(shared, place), by))).toEqual(NOT_INSTALLED)
		expect(existsSync(path.join(root, 'ran'))).toBe(false)
	},
)

it('passes over an archkit around the project that a group can change, unless it can change the project too', () => {
	const { shared, root } = projectBeside(FAILING)
	chmodSync(path.join(shared, 'node_modules/.bin'), 0o775)
	chmodSync(root, 0o755)
	expect(stop(root)).toEqual(NOT_INSTALLED)
	chmodSync(root, 0o775)
	expect(stop(root)).toMatchObject({ decision: 'block' })
})

it("runs a project's own archkit when everyone can write to it, or a third user owns it, as with a container", () => {
	const root = projectWith(FAILING)
	const modules = path.join(root, 'node_modules')
	expect(stop(root, {}, ownedByAnother(modules, 'lstatSync'))).toMatchObject({ decision: 'block' })
	chmodSync(modules, 0o777)
	expect(stop(root)).toMatchObject({ decision: 'block' })
})

it('takes the archkit at the top of the git checkout for its own, but not in a folder that everyone can write to', () => {
	const { shared, root } = projectBeside(FAILING)
	rmSync(path.join(root, '.git'), { recursive: true })
	spawnSync('git', ['init', '-q'], { cwd: shared })
	chmodSync(path.join(shared, 'node_modules'), 0o777)
	expect(stop(root)).toMatchObject({ decision: 'block' })
	chmodSync(shared, 0o777)
	expect(stop(root)).toEqual(NOT_INSTALLED)
})

it("runs a project's own archkit where everything can be written by anyone, as on a Windows drive in WSL", () => {
	const root = projectWith(FAILING)
	for (const place of ['.', ...PLACES]) {
		chmodSync(path.join(root, place), 0o777)
	}
	expect(stop(root)).toMatchObject({ decision: 'block' })
})

/** A temporary folder with the hook's folder in it as another user could have left it. */
function memoryIn(temporary: string): string {
	return path.join(temporary, `archkit-hook-${process.getuid?.()}`)
}

it('keeps what it remembers from other users of the machine', () => {
	const TMPDIR = createFolder({})
	ask(projectWith(FAILING), { TMPDIR })
	const memory = memoryIn(TMPDIR)
	const modes = [memory, ...readdirSync(memory).map(name => path.join(memory, name))].map(
		file => lstatSync(file).mode & 0o777,
	)
	expect(modes).toEqual([0o700, 0o600])
})

it('replaces a link where it remembers a session, and leaves the file behind it alone', () => {
	const TMPDIR = createFolder({ decoy: 'original' })
	const root = projectWith(FAILING)
	const session = path.join(memoryIn(TMPDIR), path.basename(root))
	mkdirSync(memoryIn(TMPDIR), { mode: 0o700 })
	symlinkSync(path.join(TMPDIR, 'decoy'), session)
	ask(root, { TMPDIR })
	expect(readFileSync(path.join(TMPDIR, 'decoy'), 'utf8')).toBe('original')
	expect(readFileSync(session, 'utf8')).toContain('archkit.json')
})

const FOREIGN: ReadonlyArray<readonly [string, (memory: string) => Record<string, string>]> = [
	[
		'that others can write to',
		memory => {
			mkdirSync(memory)
			chmodSync(memory, 0o777)
			return {}
		},
	],
	[
		'of another user',
		memory => {
			mkdirSync(memory, { mode: 0o700 })
			return ownedByAnother(memory, 'lstatSync')
		},
	],
	[
		'that is a link',
		memory => {
			mkdirSync(`${memory}-elsewhere`, { mode: 0o700 })
			symlinkSync(`${memory}-elsewhere`, memory)
			return {}
		},
	],
	[
		'that is a file',
		memory => {
			writeFileSync(memory, '')
			return {}
		},
	],
]

it.each(FOREIGN)('neither writes to nor believes a folder %s', (_name, make) => {
	const TMPDIR = createFolder({})
	const root = projectWith(FAILING)
	const memory = memoryIn(TMPDIR)
	const env = { TMPDIR, ...make(memory) }
	const isFolder = existsSync(memory) && !lstatSync(memory).isFile()
	expect(ask(root, env)).toBe('silent')
	expect(isFolder ? readdirSync(memory) : []).toEqual([])

	// What the hook would remember itself, as somebody else could write it there to have the checks skipped.
	const own = createFolder({})
	ask(root, { TMPDIR: own })
	if (isFolder) {
		const session = path.basename(root)
		writeFileSync(path.join(memory, session), readFileSync(path.join(memoryIn(own), session)))
	}
	expect(stop(root, {}, env)).toMatchObject({ decision: 'block' })
})
