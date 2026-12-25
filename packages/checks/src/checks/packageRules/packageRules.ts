import { EVERYTHING, parseFile, walk } from '../../lib/ast.ts'
import { skipped, toResult } from '../../lib/findings.ts'
import { isForTests, sourceFiles } from '../../lib/project.ts'
import { rulePackages } from '../../lib/rulePackages.ts'
import type { ImportedModule, Node, ParsedFile } from '../../lib/ast.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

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
	return imports.flatMap(imported =>
		rules.flatMap(rule => {
			const taken = refusedPart(imported, rule)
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
		const refused = names.includes(EVERYTHING) ? only : only.filter(one => names.includes(one))
		if (refused.length > 0) {
			return `${refused.join(', ')} of ${specifier}`
		}
	}
	return null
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

/** require('x') and import x = require('x'), which are no imports to the parser. */
function requires({ program, source, lineAt }: ParsedFile): ImportedModule[] {
	const found: ImportedModule[] = []
	if (!source.includes('require')) {
		return found
	}
	const add = (path: Node | undefined, start: number) => {
		const specifier = path === undefined ? null : fixedText(path)
		if (specifier !== null) {
			found.push({ specifier, kind: 'value', names: [EVERYTHING], line: lineAt(start) })
		}
	}
	walk(program, node => {
		if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'require') {
			add(node.arguments[0], node.start)
		}
		if (node.type === 'TSImportEqualsDeclaration' && node.moduleReference.type === 'TSExternalModuleReference') {
			add(node.importKind === 'type' ? undefined : node.moduleReference.expression, node.start)
		}
	})
	return found
}

/** A text written out, also in backquotes. */
function fixedText(node: Node): string | null {
	if (node.type === 'Literal') {
		return typeof node.value === 'string' ? node.value : null
	}
	return node.type === 'TemplateLiteral' && node.expressions.length === 0
		? (node.quasis[0]?.value.cooked ?? null)
		: null
}
