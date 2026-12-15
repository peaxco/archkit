import path from 'node:path'

import { parseFile } from '../../lib/ast.ts'
import { locate } from '../../lib/location.ts'
import type { ExportedName, Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/** Folders whose index.ts lists what the domain offers: the public code, and the routes for the app. */
const LISTS: ReadonlySet<string> = new Set(['actions', 'features', 'routes'])

/** Durable Objects and other classes of a Worker have to be exported from its entry. */
const ENTRY = 'src/server.ts'

/**
 * A file gives one value, named after the file, or after the folder for an index.ts. Types are left free: fallow reports
 * the ones nobody imports, and the reviewer judges the rest. Parts of a value hang on it: MyList.Item.
 */
export function checkExports(root: string, files: readonly string[]): Finding[] {
	return files.filter(isChecked).flatMap(file => checkFile(parseFile(root, file)))
}

function isChecked(file: string): boolean {
	if (file === ENTRY || file.endsWith('.d.ts')) {
		return false
	}
	const location = locate(file)
	if (location.kind === 'domainRoot') {
		return location.name !== 'index.ts'
	}
	return !(location.kind === 'domainFolder' && location.rest.join('/') === 'index.ts' && LISTS.has(location.folder))
}

function checkFile(parsed: ParsedFile): Finding[] {
	const all = parsed.exportsAll.map(({ from, line }) => ({
		rule: 'structure/export-all',
		file: parsed.file,
		line,
		message: `export * passes on everything ${from} exports, so nobody can tell what this file gives.`,
		fix: NAME_IT,
	}))
	return [...all, ...checkValues(parsed)]
}

function checkValues(parsed: ParsedFile): Finding[] {
	const values = valueExports(parsed)
	const owner = ownerName(parsed.file)
	const main = values.find(({ name }) => isNamed(name, owner)) ?? values[0]
	if (main === undefined) {
		return []
	}
	const finding = (rule: string, line: number, message: string, fix: string): Finding => ({
		rule: `structure/${rule}`,
		file: parsed.file,
		line,
		message,
		fix,
	})
	const named = isNamed(main.name, owner)
		? []
		: [
				finding(
					'export-name',
					main.line,
					`${main.name} isn't named after its ${placeOf(parsed.file)}, ${owner}.`,
					RENAME,
				),
			]
	const passed = isPassedOn(main, parsed.file)
		? [finding('export-from-elsewhere', main.line, `${main.name} is defined in ${main.from}.`, IMPORT_IT)]
		: []
	const extra = values
		.filter(value => value !== main)
		.map(value =>
			finding(
				'more-than-one-export',
				value.line,
				`${value.name} is exported besides ${main.name}.`,
				compose(main.name),
			),
		)
	return [...named, ...passed, ...extra]
}

const RENAME =
	'Name the file after the value it exports, or the value after the file. An index.ts takes its folder name.'

const NAME_IT = "Name what it passes on, as in export { List } from './List.tsx'."

const IMPORT_IT = "Import it from where it's defined. Only a folder's index.ts may pass on a value from its own folder."

function compose(main: string): string {
	return `Move it to a file named after it, or make it part of ${main}, as in ${main}.Item = Item. Types may stay.`
}

/** verbatimModuleSyntax marks every type that comes from another file, but not a local one passed on by name. */
function valueExports(parsed: ParsedFile): ExportedName[] {
	const typesOnly = localTypes(parsed)
	return parsed.exports.filter(
		({ kind, local, from }) => kind === 'value' && !(from === null && local !== null && typesOnly.has(local)),
	)
}

/** Names that are only types here. A Zod schema and the type made from it may share one name. */
function localTypes({ program }: ParsedFile): ReadonlySet<string> {
	const declared = program.body.flatMap(statement => namesOf(declarationOf(statement)))
	const values = new Set(declared.filter(({ kind }) => kind === 'value').map(({ name }) => name))
	return new Set(declared.filter(({ kind, name }) => kind === 'type' && !values.has(name)).map(({ name }) => name))
}

type Statement = ParsedFile['program']['body'][number]

type Declared = { readonly kind: 'type' | 'value'; readonly name: string }

function declarationOf(statement: Statement): Node {
	return statement.type === 'ExportNamedDeclaration' && statement.declaration !== null
		? statement.declaration
		: statement
}

function namesOf(node: Node): Declared[] {
	if (node.type === 'TSTypeAliasDeclaration' || node.type === 'TSInterfaceDeclaration') {
		return [{ kind: 'type', name: node.id.name }]
	}
	if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
		return node.id === null ? [] : [{ kind: 'value', name: node.id.name }]
	}
	if (node.type !== 'VariableDeclaration') {
		return []
	}
	return node.declarations.flatMap(({ id }): Declared[] =>
		id.type === 'Identifier' ? [{ kind: 'value', name: id.name }] : [],
	)
}

function isIndex(file: string): boolean {
	return /^index\.tsx?$/.test(path.basename(file))
}

function ownerName(file: string): string {
	return isIndex(file) ? path.basename(path.dirname(file)) : path.basename(file).replace(/\.tsx?$/, '')
}

function placeOf(file: string): string {
	return isIndex(file) ? 'folder' : 'file'
}

/** MAX_ATTEMPTS.ts and maxAttempts.ts both name MAX_ATTEMPTS. Biome decides how a file name is written. */
function isNamed(value: string, owner: string): boolean {
	const plain = (name: string) => name.toLowerCase().replaceAll('_', '')
	return plain(value) === plain(owner)
}

/** A folder's index.ts may hand on what its own folder defines. */
function isPassedOn({ from }: ExportedName, file: string): boolean {
	if (from === null) {
		return false
	}
	return !isIndex(file) || !from.startsWith('./')
}
