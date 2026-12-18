import { parseFile, walk } from '../../lib/ast.ts'
import { definedErrors } from '../../lib/definedErrors.ts'
import { sourceFiles } from '../../lib/project.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import type { Mutant } from './mutationReport.ts'

/** Those of commonError, by name: in a monorepo it takes its list from the contracts. */
const COMMON_REFUSALS = ['UNAUTHENTICATED', 'FORBIDDEN']
const REFUSED = new Set([401, 403])

/** The value of the condition with which nobody is refused any more. */
type Guard = { readonly span: readonly [number, number]; readonly letsThrough: 'true' | 'false' }

/**
 * Permission checks that were taken out without any test failing. The score alone lets one through: it is a single
 * survivor among many. But whoever breaks this line by mistake opens the door to everybody, and nothing says so.
 */
export function untestedRefusals(project: Project, survivors: readonly Mutant[]): Finding[] {
	const codes = refusalCodes(project)
	const files = new Set(sourceFiles(project))
	return [...Map.groupBy(survivors, ({ file }) => file)].flatMap(([file, mutants]) => {
		const guards = files.has(file) ? guardsIn(parseFile(project.root, file), codes) : []
		return guards.flatMap(({ span, letsThrough }) => {
			const survivor = mutants.find(
				mutant => mutant.change.to === letsThrough && mutant.span[0] === span[0] && mutant.span[1] === span[1],
			)
			return survivor === undefined ? [] : [untested(survivor)]
		})
	})
}

function untested({ file, line, status }: Mutant): Finding {
	return {
		rule: 'mutation/untested-refusal',
		file,
		line,
		message:
			status === 'survived'
				? 'archkit took this permission check out, and every test still passed.'
				: 'No test runs this permission check.',
		fix: "Add a test in which somebody who isn't allowed is refused, and nothing has changed afterwards.",
	}
}

function refusalCodes(project: Project): ReadonlySet<string> {
	const defined = sourceFiles(project)
		.flatMap(file => definedErrors(parseFile(project.root, file)).flat())
		.filter(({ status }) => status !== null && REFUSED.has(status))
	return new Set([...COMMON_REFUSALS, ...defined.map(({ code }) => code)])
}

/** if (!may) { throw commonError('FORBIDDEN') }, and the same in an else. */
function guardsIn({ program, source }: ParsedFile, codes: ReadonlySet<string>): Guard[] {
	const bytes = (offset: number) => Buffer.byteLength(source.slice(0, offset))
	const guards: Guard[] = []
	walk(program, node => {
		if (node.type !== 'IfStatement') {
			return
		}
		const span = [bytes(node.test.start), bytes(node.test.end)] as const
		if (refuses(node.consequent, codes)) {
			guards.push({ span, letsThrough: 'false' })
		}
		if (node.alternate !== null && refuses(node.alternate, codes)) {
			guards.push({ span, letsThrough: 'true' })
		}
	})
	return guards
}

/** Throws a refusal itself, and not only inside another if. */
function refuses(branch: Node, codes: ReadonlySet<string>): boolean {
	if (branch.type === 'BlockStatement') {
		return branch.body.some(statement => statement.type === 'ThrowStatement' && refuses(statement, codes))
	}
	if (branch.type !== 'ThrowStatement' || branch.argument.type !== 'CallExpression') {
		return false
	}
	const [code] = branch.argument.arguments
	return code?.type === 'Literal' && typeof code.value === 'string' && codes.has(code.value)
}
