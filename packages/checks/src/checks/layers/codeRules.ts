import { walk } from '../../lib/ast.ts'
import { hasServer } from '../../lib/config.ts'
import { locate } from '../../lib/location.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { ProjectKind } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'

import { environmentRule } from './globalRules.ts'
import { checkHono } from './honoRule.ts'
import { PUBLIC_CODE } from './matrix.ts'
import { checkServerFunctionFile } from './serverFunctions.ts'
import { checkWakuApi } from './wakuApi.ts'

/** Its env has a type of its own in each project. The environment of Node and Vite is found by type, in globalRules.ts. */
const ENV_MODULE = 'cloudflare:workers'

type Kind = Exclude<ProjectKind, 'monorepo'>

export function checkCode(parsed: ParsedFile, kind: Kind): Finding[] {
	const location = locate(parsed.file)
	const findings = [...checkEnvironmentImports(parsed, kind), ...checkComputedImports(parsed)]
	if (location.kind === 'domainRoot' && location.name === 'index.ts') {
		findings.push(...checkTypesOnly(parsed))
	}
	if (hasServer(kind)) {
		findings.push(...checkHono(parsed))
	}
	if (kind === 'waku') {
		findings.push(...checkWakuApi(parsed), ...checkServerFunctionFile(parsed))
	}
	if (location.kind !== 'domainFolder') {
		return findings
	}
	const isIndex = location.rest.join('/') === 'index.ts'
	if (isIndex && PUBLIC_CODE[kind].includes(location.folder)) {
		findings.push(...checkNoPublicTypes(parsed))
	}
	if (hasServer(kind) && location.folder === 'routes' && !location.rest.includes('__tests__')) {
		findings.push(...checkRouteTry(parsed))
	}
	return findings
}

/** handleError turns every error into its answer, the same way for every route. A catch in a route answers its own way. */
function checkRouteTry(parsed: ParsedFile): Finding[] {
	const lines: number[] = []
	walk(parsed.program, node => {
		if (node.type === 'TryStatement') {
			lines.push(parsed.lineAt(node.start))
		}
	})
	return lines.map(line => ({
		rule: 'layers/route-try-catch',
		file: parsed.file,
		line,
		message: 'A route catches an error, so it answers in a way of its own or hides what went wrong.',
		fix: 'Let it through to src/app/handleError.ts. For an answer of its own, the action throws a domain error.',
	}))
}

function checkEnvironmentImports({ file, imports }: ParsedFile, kind: Kind): Finding[] {
	const { homes, text } = environmentRule(kind)
	if (homes.includes(file)) {
		return []
	}
	return imports.filter(({ specifier }) => specifier === ENV_MODULE).map(({ line }) => ({ ...text, file, line }))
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
			fix: 'Export code from features/index.ts or actions/index.ts. Use import type here.',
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
