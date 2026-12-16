import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'

export type RunResult =
	| {
			readonly status: 'finished'
			readonly exitCode: number
			/** Data only. Warnings go to stderr, and would otherwise be read as a commit or a file name. */
			readonly stdout: string
			/** Everything it printed, for a person to read. */
			readonly output: string
	  }
	| { readonly status: 'missing'; readonly command: string }

export function run(
	root: string,
	command: string,
	args: readonly string[],
	env: Readonly<Record<string, string | undefined>> = {},
): RunResult {
	const result = spawnSync(command, args, {
		cwd: root,
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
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
	})
	if (result.error !== undefined && 'code' in result.error && result.error.code === 'ENOENT') {
		return { status: 'missing', command }
	}
	const stdout = stripVTControlCharacters(result.stdout ?? '')
	const problem = result.error === undefined ? '' : `${command} could not run: ${result.error.message}`
	const output = `${stdout}${stripVTControlCharacters(result.stderr ?? '')}${problem}`
	return { status: 'finished', exitCode: result.status ?? 1, stdout, output }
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
