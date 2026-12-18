import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import type { SpawnSyncReturns } from 'node:child_process'

export type RunResult =
	| {
			readonly status: 'finished'
			readonly exitCode: number
			/** Data only. Warnings go to stderr, and would otherwise be read as a commit or a file name. */
			readonly stdout: string
			/** Everything it printed, for a person to read. */
			readonly output: string
			/** It was stopped because it took longer than it may. */
			readonly timedOut: boolean
	  }
	| { readonly status: 'missing'; readonly command: string }

/** Nothing a check runs should take longer. A program that hangs would otherwise stop verify, and its report, for good. */
export const DEFAULT_TIMEOUT_MS = 15 * 60_000

const TIMED_OUT = '\n[archkit: timed out]\n'
const MISSING = '\n[archkit: missing]\n'
/** Exit codes of the watchdog, as timeout(1) and a shell use them. */
const TIMED_OUT_CODE = 124
const MISSING_CODE = 127
/** Time the watchdog gets to stop the tool and its own processes, before spawnSync stops the watchdog. */
const GRACE_MS = 30_000

/**
 * Starts the tool in a process group of its own, and stops the whole group when the tool takes too long or ends.
 * Killing the tool alone would leave its workers, such as vitest's, running and holding the output open, so the run
 * wouldn't end. Windows has no process groups; taskkill /t stops the tree.
 */
const WATCHDOG = `
const { spawn, spawnSync } = require('node:child_process')
const [limit, command, ...args] = process.argv.slice(1)
const windows = process.platform === 'win32'
const child = spawn(command, args, { stdio: 'inherit', detached: !windows })
const stop = () => {
	try {
		if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'])
		else process.kill(-child.pid, 'SIGKILL')
	} catch {}
}
const timer = setTimeout(() => {
	stop()
	process.stderr.write(${JSON.stringify(TIMED_OUT)})
	process.exit(${TIMED_OUT_CODE})
}, Number(limit))
child.on('error', error => {
	clearTimeout(timer)
	process.stderr.write(error.code === 'ENOENT' ? ${JSON.stringify(MISSING)} : command + ' could not run: ' + error.message)
	process.exit(error.code === 'ENOENT' ? ${MISSING_CODE} : 1)
})
child.on('exit', code => {
	clearTimeout(timer)
	stop()
	process.exit(code ?? 1)
})
`

/**
 * Runs a command in the project. With a time limit, as for a check's tool, the command and everything it starts are
 * stopped when it takes longer. Without one, as for git, it gets DEFAULT_TIMEOUT_MS and only it is stopped.
 */
export function run(
	root: string,
	command: string,
	args: readonly string[],
	env: Readonly<Record<string, string | undefined>> = {},
	timeoutMs?: number,
): RunResult {
	const options = {
		cwd: root,
		encoding: 'utf8' as const,
		maxBuffer: 64 * 1024 * 1024,
		timeout: timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : timeoutMs + GRACE_MS,
		killSignal: 'SIGKILL' as const,
		env: {
			...process.env,
			// Inherited, it would change what a build produces, and so the result of a check.
			NODE_ENV: undefined,
			// Set while a hook runs. With it, git would take any folder it's started in for the top of the repository.
			GIT_DIR: undefined,
			GIT_WORK_TREE: undefined,
			...env,
			PATH: withLocalBins(root),
			FORCE_COLOR: '0',
			NO_COLOR: '1',
		},
	}
	const result =
		timeoutMs === undefined
			? spawnSync(command, args, options)
			: spawnSync(process.execPath, ['-e', WATCHDOG, '--', String(timeoutMs), command, ...args], options)
	return resultOf(command, result, timeoutMs ?? DEFAULT_TIMEOUT_MS)
}

/** What spawnSync gave, with the watchdog's own words taken out. */
function resultOf(command: string, result: SpawnSyncReturns<string>, limit: number): RunResult {
	const stderr = result.stderr ?? ''
	const errorCode = errorCodeOf(result.error)
	if (errorCode === 'ENOENT' || watchdogSaid(result, MISSING_CODE, MISSING)) {
		return { status: 'missing', command }
	}
	const timedOut = errorCode === 'ETIMEDOUT' || watchdogSaid(result, TIMED_OUT_CODE, TIMED_OUT)
	const stdout = stripVTControlCharacters(result.stdout ?? '')
	const printed = stripVTControlCharacters(timedOut ? stderr.slice(0, -TIMED_OUT.length) : stderr)
	const output = `${stdout}${printed}${problemOf(command, result.error, timedOut, limit)}`
	return { status: 'finished', exitCode: result.status ?? 1, stdout, output, timedOut }
}

function errorCodeOf(error: Error | undefined): unknown {
	return error !== undefined && 'code' in error ? error.code : undefined
}

function watchdogSaid(result: SpawnSyncReturns<string>, code: number, words: string): boolean {
	return result.status === code && (result.stderr ?? '').endsWith(words)
}

function problemOf(command: string, error: Error | undefined, timedOut: boolean, limit: number): string {
	if (timedOut) {
		return `${command} was stopped after ${limit / 60_000} minutes.`
	}
	return error === undefined ? '' : `${command} could not run: ${error.message}`
}

/** What a command answered, without its warnings, or null when it failed. */
export function outputOf(root: string, command: string, args: readonly string[]): string | null {
	const result = run(root, command, args)
	return result.status === 'finished' && result.exitCode === 0 ? result.stdout.trim() : null
}

/** Local tools come first, also the ones a monorepo hoists to a parent folder. */
function withLocalBins(root: string): string {
	const bins: string[] = []
	for (let folder = root; ; folder = path.dirname(folder)) {
		const bin = path.join(folder, 'node_modules/.bin')
		if (existsSync(bin)) {
			bins.push(bin)
		}
		if (folder === path.dirname(folder)) {
			break
		}
	}
	return [...bins, process.env['PATH'] ?? ''].join(path.delimiter)
}
