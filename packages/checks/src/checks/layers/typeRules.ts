import { hasServer } from '../../lib/config.ts'
import { memberType, withTypes } from '../../lib/types.ts'
import type { Config } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'
import type { TypedFile } from '../../lib/types.ts'

import { checkDatabase } from './databaseRules.ts'
import { watchGlobals } from './globalRules.ts'
import { checkServerFunctionArguments } from './serverFunctionArguments.ts'
import { watchTransactions } from './transactionRules.ts'
import { watchValues } from './uncheckedValues.ts'
import { watchPackages } from './untypedPackages.ts'
import type { IsSchema } from './uncheckedUses.ts'

/** The rules that depend on what a value is, and not on what it's called. */
export function checkTypes(root: string, files: readonly string[], { kind }: Config): Finding[] {
	if (files.length === 0) {
		return []
	}
	return withTypes(root, types => {
		if (types === null) {
			return [UNREADABLE]
		}
		const checkGlobals = watchGlobals(types.checker, kind)
		const checkValues = watchValues(types.checker, kind)
		const checkPackages = watchPackages(types.checker)
		const checkTransactions = watchTransactions(types, files)
		return files.flatMap(file => {
			const typed = types.read(file)
			if (typed === null) {
				return []
			}
			return onePerLine([
				...checkGlobals(typed),
				...checkValues(typed),
				...checkPackages(typed),
				...(hasServer(kind) ? [...checkDatabase(typed), ...checkTransactions(typed)] : []),
				...(kind === 'waku' ? checkServerFunctionArguments(root, file, schemasIn(typed)) : []),
			])
		})
	})
}

/** Where the schemas of a file end. Every schema of Zod has _zod, and nothing else that has a parse() does. */
function schemasIn({ nodes, typeOf, checker }: TypedFile): IsSchema {
	return end => nodes.some(node => node.end === end && memberType(typeOf(node), '_zod', checker) !== undefined)
}

const UNREADABLE: Finding = {
	rule: 'layers/no-types',
	file: 'tsconfig.json',
	line: 1,
	message: 'TypeScript finds no project here, so nobody knows what the code uses.',
	fix: 'Copy tsconfig.json from the archkit template.',
}

/** One mistake often shows in several parts of a line. */
function onePerLine(findings: readonly Finding[]): Finding[] {
	const unique = new Map(findings.map(finding => [`${finding.rule}:${finding.line}`, finding]))
	return [...unique.values()].sort((a, b) => a.line - b.line)
}
