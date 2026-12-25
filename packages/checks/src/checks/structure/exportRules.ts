import path from 'node:path'

import { parseFile } from '../../lib/ast.ts'
import { locate } from '../../lib/location.ts'
import { publicFiles } from '../../lib/publicFiles.ts'
import type { ExportedName, Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/** Folders where each file or folder is one thing the business talks about, so it gives one value. */
const ONE_VALUE: ReadonlySet<string> = new Set(['actions', 'components', 'features', 'routes'])
/** Those of a Waku domain. Outside the domains, another kind of app may use these names for something else. */
const ONE_VALUE_IN_DOMAIN: ReadonlySet<string> = new Set([...ONE_VALUE, 'pages', 'serverFunctions'])

/** Durable Objects and other classes of a Worker have to be exported from its entry. */
const ENTRIES: ReadonlySet<string> = new Set(['src/server.ts', 'src/waku.server.ts'])

/**
 * How much a file may give:
 * - one: one value, named after the file, or after the folder for an index.ts. Parts of it hang on it: MyList.Item.
 * - topic: everything about one topic, so several values. Its name is for people to judge.
 * - list: an index.ts that says what others may use of its folder.
 * Types are left free: fallow reports the ones nobody imports, and the reviewer judges the rest.
 */
type Style = 'one' | 'topic' | 'list' | 'unchecked'

export function checkExports(root: string, files: readonly string[]): Finding[] {
	return files.flatMap(file => {
		const style = styleOf(file)
		return style === 'unchecked' ? [] : checkFile(parseFile(root, file), style)
	})
}

/**
 * Outside its domains, a library's folders are its own, so a file there is about a topic whatever the folder is called. A
 * published file gathers what others may use from anywhere in the library, so it may pass on more than its own folder.
 */
export function checkLibraryExports(root: string, files: readonly string[]): Finding[] {
	const [inDomains = [], free = []] = [true, false].map(wanted =>
		files.filter(file => (locate(file).kind !== 'outside') === wanted),
	)
	const published = publicFiles(root)
	const gathers = (value: ExportedName, file: string) =>
		(published?.has(file) ?? isIndex(file)) && value.from?.startsWith('.') === true
	return [
		...checkExports(root, inDomains),
		...free
			.filter(file => !file.endsWith('.d.ts'))
			.map(file => parseFile(root, file))
			.flatMap(parsed => [
				...exportsAll(parsed),
				...valueExports(parsed)
					.filter(value => isPassedOn(value, parsed.file) && !gathers(value, parsed.file))
					.map(value => passedOn(parsed.file, value)),
			]),
	]
}

function styleOf(file: string): Style {
	if (ENTRIES.has(file) || file.endsWith('.d.ts')) {
		return 'unchecked'
	}
	const location = locate(file)
	if (location.kind === 'domainRoot') {
		return location.name === 'index.ts' ? 'unchecked' : 'topic'
	}
	// Outside the domains, the folder right below src.
	return location.kind === 'domainFolder'
		? styleIn(file, [location.folder, ...location.rest], ONE_VALUE_IN_DOMAIN)
		: styleIn(file, file.split('/').slice(1), ONE_VALUE)
}

function styleIn(file: string, [folder = '', ...rest]: readonly string[], oneValue: ReadonlySet<string>): Style {
	if (!oneValue.has(folder)) {
		return file.endsWith('.tsx') ? 'one' : 'topic'
	}
	if (rest.length === 1 && isIndex(file)) {
		return 'list'
	}
	return isShared(folder, rest) ? 'topic' : 'one'
}

/** What several routes need sits beside their folders, and what one route needs sits inside its own. */
function isShared(folder: string, rest: readonly string[]): boolean {
	const name = rest.at(-1) ?? ''
	return (folder === 'routes' || folder === 'features') && name.endsWith('.ts') && !isIndex(name)
}

function checkFile(parsed: ParsedFile, style: Exclude<Style, 'unchecked'>): Finding[] {
	if (style === 'list') {
		return []
	}
	const values = valueExports(parsed)
	return [
		...exportsAll(parsed),
		...values.filter(value => isPassedOn(value, parsed.file)).map(value => passedOn(parsed.file, value)),
		...(style === 'one' ? checkOneValue(parsed.file, values) : []),
	]
}

function exportsAll({ file, exportsAll: all }: ParsedFile): Finding[] {
	return all.map(({ from, line }) => ({
		rule: 'structure/export-all',
		file,
		line,
		message: `export * passes on everything ${from} exports, so nobody can tell what this file gives.`,
		fix: NAME_IT,
	}))
}

function passedOn(file: string, { name, from, line }: ExportedName): Finding {
	return {
		rule: 'structure/export-from-elsewhere',
		file,
		line,
		message: `${name} is defined in ${from}.`,
		fix: IMPORT_IT,
	}
}

function checkOneValue(file: string, values: readonly ExportedName[]): Finding[] {
	const owner = ownerName(file)
	const main = values.find(({ name }) => isNamed(name, owner)) ?? values[0]
	if (main === undefined) {
		return []
	}
	const name = {
		rule: 'structure/export-name',
		file,
		line: main.line,
		message: `${main.name} isn't named after its ${isIndex(file) ? 'folder' : 'file'}, ${owner}.`,
		fix: RENAME,
	}
	const extra = values
		.filter(value => value !== main)
		.map(value => ({
			rule: 'structure/more-than-one-export',
			file,
			line: value.line,
			message: `${value.name} is exported besides ${main.name}.`,
			fix: compose(main.name),
		}))
	return [...(isNamed(main.name, owner) ? [] : [name]), ...extra]
}

const RENAME =
	'Name the file after the value it exports, or the value after the file. An index.ts takes its folder name.'

const NAME_IT = "Name what it passes on, as in export { List } from './List.tsx'."

const IMPORT_IT = "Import it from where it's defined. Only a folder's index.ts may pass on a value from its own folder."

function compose(main: string): string {
	return `An action, a component, a feature and a route each have a file of their own. Move it there, or make it part of ${main}, as in ${main}.Item = Item. Types may stay.`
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

/** userCard.tsx and UserCard.tsx both name UserCard. Biome decides how a file name is written. */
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
