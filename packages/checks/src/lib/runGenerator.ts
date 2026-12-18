import { run } from './run.ts'

type GeneratorResult =
	{ readonly status: 'done' } | { readonly status: 'failed'; readonly reason: string; readonly fix: string }

/** drizzle-kit prints an error like any other program, but then says that all went well. */
const STACK_TRACE = /^\s+at .+:\d+:\d+\)?$/m
const QUESTION = /Interactive prompts|\bTTY\b/

/** More than one program with its arguments: a && b, a > file, NAME=value a. */
const NEEDS_SHELL = /[&|;<>$`()]|^\w+=/

/** Yarn knows the programs of this project, and a person's terminal doesn't. */
export function forTerminal(command: string): string {
	if (NEEDS_SHELL.test(command)) {
		return `yarn exec '${command.replaceAll("'", `'\\''`)}'`
	}
	return /^yarn\b/.test(command) ? command : `yarn ${command}`
}

/** A generator that waits for an answer nobody gives would otherwise stop verify for good. */
const GENERATOR_TIMEOUT_MS = 10 * 60_000

export function runGenerator(root: string, command: string): GeneratorResult {
	const result = run(root, 'sh', ['-c', command], {}, GENERATOR_TIMEOUT_MS)
	if (result.status === 'missing') {
		return { status: 'failed', reason: 'sh is missing', fix: 'Install it.' }
	}
	if (result.timedOut) {
		return {
			status: 'failed',
			reason: `it was stopped after ${GENERATOR_TIMEOUT_MS / 60_000} minutes`,
			fix: `Run "${forTerminal(command)}" in a terminal and see where it waits.`,
		}
	}
	const { output, exitCode } = result
	if (QUESTION.test(output)) {
		return {
			status: 'failed',
			reason: 'it has a question, such as whether a column is new or renamed',
			fix: `A person has to answer it: run "${forTerminal(command)}" in a terminal.`,
		}
	}
	if (exitCode === 0 && !STACK_TRACE.test(output)) {
		return { status: 'done' }
	}
	return { status: 'failed', reason: output.trim().slice(-500), fix: 'Fix the command or its input.' }
}
