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

export function runGenerator(root: string, command: string): GeneratorResult {
	const result = run(root, 'sh', ['-c', command])
	if (result.status === 'missing') {
		return { status: 'failed', reason: 'sh is missing', fix: 'Install it.' }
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
