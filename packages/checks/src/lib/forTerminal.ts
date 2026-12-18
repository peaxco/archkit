/** More than one program with its arguments: a && b, a > file, NAME=value a. */
const NEEDS_SHELL = /[&|;<>$`()]|^\w+=/

/** Yarn knows the programs of this project, and a person's terminal doesn't. */
export function forTerminal(command: string): string {
	if (NEEDS_SHELL.test(command)) {
		return `yarn exec '${command.replaceAll("'", `'\\''`)}'`
	}
	return /^yarn\b/.test(command) ? command : `yarn ${command}`
}
