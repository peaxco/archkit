import type { CheckResult } from '../../lib/findings.ts'

import type { TestFile } from './testFacts.ts'

/** In a bigger project, only tests that a review has to read are printed by name: in changed and in flagged files. */
const LISTED_IN_FULL = 100

export function describeTests(files: readonly TestFile[], facts: CheckResult): string {
	const count = files.reduce((sum, { tests }) => sum + tests.length, 0)
	const flagged = new Set(facts.status === 'failed' ? facts.findings.map(({ file }) => file) : [])
	return [
		`${count} tests in ${files.length} files`,
		...files.flatMap(({ file, change, tests }) => [
			`  ${file} (${tests.length}${change === 'changed' ? ', changed here' : ''})`,
			...(count <= LISTED_IN_FULL || change === 'changed' || flagged.has(file)
				? tests.map(({ name, line }) => `    ${line}  ${name}`)
				: []),
		]),
	].join('\n')
}
