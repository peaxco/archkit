import { skipped, toResult } from '../../lib/findings.ts'
import { isForTests, isGenerated, isTestFile, sourceFiles } from '../../lib/project.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { checkCopiedSchemas } from './copiedSchemas.ts'
import { checkDomains } from './domainRules.ts'
import { checkEmptyTests } from './emptyTests.ts'
import { checkErrorCodes } from './errorCodes.ts'
import { checkExports } from './exportRules.ts'
import { checkFolderIndexes } from './folderIndexes.ts'
import { foldersFor } from './folders.ts'
import { checkHiddenCode } from './hiddenCode.ts'
import { checkRepeatedCode } from './repeatedCode.ts'
import { checkRepeatedTexts } from './repeatedTexts.ts'
import { sharedRouteFiles } from './sharedRouteFiles.ts'
import { checkSmallFiles } from './smallFiles.ts'
import { checkSplitTests } from './splitTests.ts'
import { checkTests } from './testRules.ts'

const CHECK = 'structure'

export function structure(project: Project): CheckResult {
	const { kind } = project.config
	if (kind === 'monorepo') {
		return skipped(CHECK, 'notApplicable', 'Checked in each workspace')
	}
	const folders = foldersFor(kind)
	const files = project.files.filter(file => file.startsWith('src/') && !isGenerated(project.config, file))
	const sources = sourceFiles(project)
	const production = sources.filter(file => !isTestFile(file))
	const app = sources.filter(file => !isForTests(file))
	const copiedSchemas = checkCopiedSchemas(project.root, files)
	return toResult(CHECK, [
		...checkDomains(files, folders, sharedRouteFiles(project.root, files)),
		...checkFolderIndexes(files),
		...checkSmallFiles(project.root, files),
		...copiedSchemas,
		// A copied schema is already reported, also when the copy differs.
		...checkRepeatedCode(project.root, app).filter(
			({ file, line }) => !copiedSchemas.some(one => one.file === file && one.line === line),
		),
		// Apart from the app's code: a test may write out what it expects, also when the code says the same.
		...checkRepeatedCode(project.root, sources.filter(isForTests)),
		...checkRepeatedTexts(project.root, app),
		...checkSplitTests(project.root, files),
		...checkTests(files, kind, folders.units),
		...checkEmptyTests(project.root, sources.filter(isForTests)),
		...checkLetterCase(project.files),
		...checkHiddenCode(project),
		...checkExports(project.root, production),
		...(kind === 'backend' ? checkErrorCodes(project.root, production) : []),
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
