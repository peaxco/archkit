import { skipped, toResult } from '../../lib/findings.ts'
import { isGenerated, isTestFile, sourceFiles } from '../../lib/project.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { checkDomains } from './domainRules.ts'
import { checkExports } from './exportRules.ts'
import { foldersFor } from './folders.ts'
import { checkHiddenCode } from './hiddenCode.ts'
import { checkTests } from './testRules.ts'

const CHECK = 'structure'

export function structure(project: Project): CheckResult {
	const { kind } = project.config
	if (kind === 'monorepo') {
		return skipped(CHECK, 'notApplicable', 'Checked in each workspace')
	}
	const folders = foldersFor(kind)
	const files = project.files.filter(file => file.startsWith('src/') && !isGenerated(project.config, file))
	return toResult(CHECK, [
		...checkDomains(files, folders),
		...checkTests(files, kind, folders.units),
		...checkLetterCase(project.files),
		...checkHiddenCode(project),
		...checkExports(
			project.root,
			sourceFiles(project).filter(file => !isTestFile(file)),
		),
	])
}

/** macOS treats userCard.tsx and UserCard.tsx as one file, Linux doesn't. */
function checkLetterCase(files: readonly string[]): Finding[] {
	const seen = new Map<string, string>()
	return files.flatMap(file => {
		const key = file.toLowerCase()
		const other = seen.get(key)
		seen.set(key, file)
		if (other === undefined) {
			return []
		}
		return [
			{
				rule: 'structure/letter-case',
				file,
				line: 1,
				message: `Differs from ${other} only in letter case.`,
				fix: 'Rename one of them.',
			},
		]
	})
}
