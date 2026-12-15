import { parseFile } from '../../lib/ast.ts'
import { skipped, toResult } from '../../lib/findings.ts'
import { isTestFile, sourceFiles } from '../../lib/project.ts'
import type { CheckResult } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { checkCode } from './codeRules.ts'
import { checkImport } from './importRules.ts'
import { createLeavingCheck } from './otherApps.ts'
import { createResolver } from './resolve.ts'
import { checkTypes } from './typeRules.ts'

const CHECK = 'layers'

export function layers(project: Project): CheckResult {
	const { config } = project
	if (config.kind === 'monorepo') {
		return skipped(CHECK, 'notApplicable', 'Checked in each workspace')
	}
	const { kind } = config
	const resolve = createResolver(project.root)
	const checkLeaving = createLeavingCheck(project.root)
	const files = sourceFiles(project).filter(file => !isTestFile(file))
	const findings = files.flatMap(file => {
		const parsed = parseFile(project.root, file)
		const edges = parsed.imports.flatMap(imported => {
			const target = resolve(file, imported.specifier)
			return target === null ? [] : checkImport({ kind, file, target, imported })
		})
		return [...edges, ...checkLeaving(parsed), ...checkCode(parsed, kind)]
	})
	return toResult(CHECK, [...findings, ...checkTypes(project.root, files, config)])
}
