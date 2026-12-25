import { ALL_BUT_DEFAULT, EVERYTHING, parseFile } from '../../lib/ast.ts'
import { skipped, toResult } from '../../lib/findings.ts'
import { isForTests, sourceFiles } from '../../lib/project.ts'
import { rulePackages } from '../../lib/rulePackages.ts'
import type { ImportedModule, ParsedFile } from '../../lib/ast.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { lazyNames, requires } from './lazyImports.ts'
import { loadRules } from './loadRules.ts'
import { isPartOf } from './rulesFile.ts'
import type { PackageRule } from './loadRules.ts'

const CHECK = 'packageRules'

const ONE_OF = new Intl.ListFormat('en', { type: 'disjunction' })

/**
 * Rules that a dependency brings along, such as "import this instead of that". They are data that archkit reads, never code
 * that it runs. A check of its own, so that it also works where Biome's settings are not archkit's.
 */
export function packageRules(project: Project): CheckResult {
	if (project.config.kind === 'monorepo') {
		return skipped(CHECK, 'notApplicable', 'Checked in each workspace')
	}
	if (rulePackages(project.config).length === 0) {
		return skipped(CHECK, 'notApplicable', 'No "rulesFrom" in archkit.json')
	}
	const { rules, findings } = loadRules(project)
	// Tests may use the real thing, to replace it or to compare with it.
	const files = sourceFiles(project).filter(file => !isForTests(file))
	return toResult(CHECK, [...findings, ...files.flatMap(file => checkFile(parseFile(project.root, file), rules))])
}

function checkFile(parsed: ParsedFile, rules: readonly PackageRule[]): Finding[] {
	// A type is gone before anything runs.
	const imports = [...parsed.imports, ...requires(parsed)].filter(({ kind }) => kind === 'value')
	const lazy = lazyNames(parsed)
	return imports.flatMap(imported =>
		rules.flatMap(rule => {
			const taken = refusedPart({ ...imported, names: lazy.get(imported.start) ?? imported.names }, rule)
			return taken === null ? [] : [replaced(parsed.file, imported.line, { rule, taken })]
		}),
	)
}

/** What of this import the rule refuses, in words, or null when it is allowed. */
function refusedPart({ specifier, names }: ImportedModule, { modules }: PackageRule): string | null {
	for (const { name, only } of modules) {
		if (!isPartOf(specifier, name)) {
			continue
		}
		if (only === undefined) {
			return specifier
		}
		const refused = only.filter(one => takes(names, one))
		if (refused.length > 0) {
			return `${refused.join(', ')} of ${specifier}`
		}
	}
	return null
}

function takes(names: readonly string[], one: string): boolean {
	return names.includes(one) || names.includes(EVERYTHING) || (names.includes(ALL_BUT_DEFAULT) && one !== 'default')
}

type Refused = { readonly rule: PackageRule; readonly taken: string }

function replaced(file: string, line: number, { rule: { from, id, use, reason }, taken }: Refused): Finding {
	return {
		rule: `${CHECK}/${from}/${id}`,
		file,
		line,
		message: `${from} replaces ${taken}. ${reason}`,
		fix: `Import ${ONE_OF.format(use.names)} from ${use.entry}.`,
	}
}
