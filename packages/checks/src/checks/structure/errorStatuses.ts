import { isCallExpression, isIdentifier } from 'typescript/ast/is'

import { countErrorLists } from '../../lib/definedErrors.ts'
import { locate } from '../../lib/location.ts'
import { withTypes } from '../../lib/types.ts'
import type { Finding } from '../../lib/findings.ts'
import type { TypedFile } from '../../lib/types.ts'

type ErrorStatus = { readonly file: string; readonly line: number; readonly code: string; readonly status: number }

/**
 * A client acts on the code and the status, so one code has the same status everywhere. The compiler reads the lists: one
 * can come from another package, or take over the codes of another list. A status that isn't one known number is left out.
 */
export function checkErrorStatuses(root: string, files: readonly string[]): Finding[] {
	const withLists = files.map(file => ({ file, lists: countErrorLists(root, file) })).filter(({ lists }) => lists > 0)
	// One list can't contradict itself, so then there is no need to start the compiler.
	if (withLists.reduce((sum, { lists }) => sum + lists, 0) < 2) {
		return []
	}
	const statuses = withTypes(root, types =>
		withLists
			.map(({ file }) => file)
			.sort(sharedFirst)
			.flatMap(file => {
				const typed = types?.read(file)
				return typed ? statusesIn(typed) : []
			}),
	)
	return [...Map.groupBy(statuses, ({ code }) => code).values()].flatMap(conflicts)
}

/** What all domains use is right, and the domain has to follow it. */
function sharedFirst(a: string, b: string): number {
	const isInDomain = (file: string) => Number(locate(file).kind !== 'outside')
	return isInDomain(a) - isInDomain(b) || (a < b ? -1 : 1)
}

function conflicts([first, ...later]: readonly ErrorStatus[]): Finding[] {
	return first === undefined
		? []
		: later
				.filter(({ status }) => status !== first.status)
				.map(({ file, line, code, status }) => ({
					rule: 'structure/error-code-with-two-statuses',
					file,
					line,
					message: `${code} is ${status} here and ${first.status} in ${first.file}, so a client can't know what it means.`,
					fix: 'Give both the same status. If they mean different things, give one a name that says so.',
				}))
}

function statusesIn(typed: TypedFile): ErrorStatus[] {
	const { file, nodes, checker, lineOf } = typed
	const lists = nodes
		.filter(isCallExpression)
		.filter(({ expression }) => isIdentifier(expression) && expression.text === 'defineErrors')
	return lists.flatMap(call => {
		const type = call.arguments[0] && checker.getTypeAtLocation(call.arguments[0])
		return (type ? checker.getPropertiesOfType(type) : []).flatMap(property => {
			const status = checker.getTypeOfSymbol(property)
			const written = property.declarations[0]?.resolve()
			// The code can be written in another file, and then the call that takes it over is the place to look at.
			const isHere = written?.getSourceFile().fileName === call.getSourceFile().fileName
			const line = lineOf(isHere && written !== undefined ? written : call)
			return status?.isNumberLiteralType() ? [{ file, line, code: property.name, status: status.value }] : []
		})
	})
}
