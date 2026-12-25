import { hasServer } from '../../lib/config.ts'
import { withTypes } from '../../lib/types.ts'
import type { Config } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'

import { checkDatabase } from './databaseRules.ts'
import { watchGlobals } from './globalRules.ts'
import { watchValues } from './uncheckedValues.ts'
import { watchPackages } from './untypedPackages.ts'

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
		return files.flatMap(file => {
			const typed = types.read(file)
			if (typed === null) {
				return []
			}
			return onePerLine([
				...checkGlobals(typed),
				...checkValues(typed),
				...checkPackages(typed),
				...(hasServer(kind) ? checkDatabase(typed) : []),
			])
		})
	})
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
