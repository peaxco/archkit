import { linesOf, startsWith } from '../../lib/directives.ts'
import { locate } from '../../lib/location.ts'
import type { ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/**
 * Everything that a file with 'use server' exports can be called by anybody on the internet, with any arguments. So these
 * files have a folder of their own, where a review finds them.
 */
export function checkServerFunctionFile(parsed: ParsedFile): Finding[] {
	if (!isServerFunction(parsed.file)) {
		return linesOf(parsed, 'use server').map(line => ({
			rule: 'layers/server-function-place',
			file: parsed.file,
			line,
			message: "Anybody can call what stands under 'use server', and only serverFunctions/ may hold that.",
			fix: 'Move it to src/domains/<domain>/serverFunctions/<name>/index.ts.',
		}))
	}
	if (!startsWith(parsed, 'use server')) {
		return [
			{
				rule: 'layers/server-function-directive',
				file: parsed.file,
				line: 1,
				message:
					"Without 'use server' at the top, this is no server function, and its code is sent to the browser.",
				fix: "Make 'use server' the first line of the file.",
			},
		]
	}
	return []
}

/** The index.ts of a server function. What stands beside it helps it, and nobody calls that from outside. */
export function isServerFunction(file: string): boolean {
	const location = locate(file)
	return (
		location.kind === 'domainFolder' &&
		location.folder === 'serverFunctions' &&
		location.rest.length === 2 &&
		location.rest[1] === 'index.ts'
	)
}
