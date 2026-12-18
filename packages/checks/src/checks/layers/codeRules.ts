import { locate } from '../../lib/location.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { ProjectKind } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'

import { ENVIRONMENT } from './globalRules.ts'
import { PUBLIC_CODE } from './matrix.ts'

/** Its env has a type of its own in each project. The environment of Node and Vite is found by type, in globalRules.ts. */
const ENV_MODULE = 'cloudflare:workers'

type Kind = Exclude<ProjectKind, 'monorepo'>

export function checkCode(parsed: ParsedFile, kind: Kind): Finding[] {
	const location = locate(parsed.file)
	const findings = [...checkEnvironmentImports(parsed), ...checkComputedImports(parsed)]
	if (location.kind === 'domainRoot' && location.name === 'index.ts') {
		findings.push(...checkTypesOnly(parsed))
	}
	if (location.kind !== 'domainFolder') {
		return findings
	}
	const isIndex = location.rest.join('/') === 'index.ts'
	if (isIndex && location.folder === PUBLIC_CODE[kind]) {
		findings.push(...checkNoPublicTypes(parsed))
	}
	return findings
}

function checkEnvironmentImports({ file, imports }: ParsedFile): Finding[] {
	if (file === ENVIRONMENT.home) {
		return []
	}
	return imports
		.filter(({ specifier }) => specifier === ENV_MODULE)
		.map(({ line }) => ({ ...ENVIRONMENT.text, file, line }))
}

/** Every import must be one the layer rules can read, or one domain could reach into another unseen. */
function checkComputedImports({ file, computedImports }: ParsedFile): Finding[] {
	return computedImports.map(line => ({
		rule: 'layers/dynamic-import-path',
		file,
		line,
		message: 'This import() builds its path while the code runs, so no check can see what it imports.',
		fix: "Write the path out, as import('./x.ts'). For a choice between modules, import each by name in a map.",
	}))
}

function checkTypesOnly(parsed: ParsedFile): Finding[] {
	return parsed.program.body
		.filter(node => !isTypeStatement(node))
		.map(node => ({
			rule: 'layers/index-is-types-only',
			file: parsed.file,
			line: parsed.lineAt(node.start),
			message: "A domain's index.ts defines types only: no code and no re-exports.",
			fix: 'Export code from features/index.ts (frontend) or actions/index.ts (backend). Use import type here.',
		}))
}

function isTypeStatement(node: Node): boolean {
	if (node.type === 'TSTypeAliasDeclaration' || node.type === 'TSInterfaceDeclaration') {
		return true
	}
	if (node.type === 'ImportDeclaration') {
		return node.importKind === 'type'
	}
	if (node.type !== 'ExportNamedDeclaration' || node.declaration === null) {
		return false
	}
	return isTypeStatement(node.declaration)
}

function checkNoPublicTypes(parsed: ParsedFile): Finding[] {
	return parsed.program.body
		.filter(node => node.type === 'ExportNamedDeclaration' && node.exportKind === 'type')
		.map(node => ({
			rule: 'layers/public-type-outside-index',
			file: parsed.file,
			line: parsed.lineAt(node.start),
			message: 'Public types come only from the index.ts of the domain.',
			fix: 'Define this type in src/domains/<domain>/index.ts.',
		}))
}
