import path from 'node:path'

import { parseFile, walk } from '../../lib/ast.ts'
import { isForTests } from '../../lib/project.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

type Kind = 'function' | 'type' | 'value'

type Declaration = {
	readonly kind: Kind
	readonly name: string
	readonly code: string
	/** The code of what it uses of its file, and where the rest comes from: around another schema it does something else. */
	readonly uses: string
	readonly file: string
	readonly line: number
}

/** Anything shorter says the same by chance. fallow finds long copies; this finds what is too short for it. */
const SHORTEST = 40
/** A short function under another name can mean something else, such as sameAddress and sameSymbol. */
const SHORTEST_RENAMED = 80
/** The arguments of two functions are often the same one or two fields, and that is no copy. */
const FEWEST_FIELDS = 3

/**
 * A function, type or value that two files declare with the same code. Comments and spaces don't count. These are no
 * copies: a plain number or text, because two limits of 10 seconds can be two decisions; what new makes, because each is a
 * thing of its own; values with different names; the props of two components; and code that uses something which the other
 * file declares differently or takes from another module.
 */
export function checkRepeatedCode(root: string, files: readonly string[]): Finding[] {
	const all = files.toSorted().flatMap(file => declarationsIn(parseFile(root, file)))
	return [...Map.groupBy(all, ({ code, uses }) => `${code}\n${uses}`).values()].flatMap(([first, ...others]) =>
		first === undefined
			? []
			: others.flatMap((one, index) => {
					const original = [first, ...others.slice(0, index)].find(other => isCopy(one, other))
					return original === undefined ? [] : [repeated(one, original)]
				}),
	)
}

function isCopy(one: Declaration, other: Declaration): boolean {
	if (one.file === other.file || one.kind !== other.kind) {
		return false
	}
	if (one.name === other.name) {
		return true
	}
	return one.kind === 'type' || (one.kind === 'function' && one.code.length >= SHORTEST_RENAMED)
}

function declarationsIn(parsed: ParsedFile): Declaration[] {
	const statements = parsed.program.body.map(node =>
		node.type === 'ExportNamedDeclaration' && node.declaration !== null ? node.declaration : node,
	)
	const own = new Map(
		statements.flatMap(everyName).map(({ name, part }): [string, string] => [name, codeOf(parsed, part, name)]),
	)
	const imported = new Map(parsed.program.body.flatMap(node => importsOf(node, parsed.file)))
	return statements
		.flatMap(node => namedParts(node))
		.map(({ kind, name, part, start }) => ({
			kind,
			name,
			code: codeOf(parsed, part, name),
			uses: usedBy(name, own, imported),
			file: parsed.file,
			line: parsed.lineAt(start),
		}))
		.filter(({ code }) => code.length >= SHORTEST)
}

/** Everything a file declares, also what is too short or too much its own to be a copy. */
function everyName(node: Node): { readonly name: string; readonly part: Node }[] {
	if (node.type === 'VariableDeclaration') {
		return node.declarations.flatMap(({ id, init }) =>
			id.type === 'Identifier' && init !== null ? [{ name: id.name, part: init }] : [],
		)
	}
	if (node.type === 'TSTypeAliasDeclaration') {
		return [{ name: node.id.name, part: node.typeAnnotation }]
	}
	if (node.type === 'TSInterfaceDeclaration') {
		return [{ name: node.id.name, part: node.body }]
	}
	const isNamed = node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration'
	return isNamed && node.id !== null ? [{ name: node.id.name, part: node }] : []
}

/** Each name the file imports, with where it comes from, so that '../a.ts' of two folders are two things. */
function importsOf(node: Node, file: string): [string, string][] {
	if (node.type !== 'ImportDeclaration') {
		return []
	}
	const { value } = node.source
	const module = value.startsWith('.')
		? path.posix.join(path.posix.dirname(file), value)
		: value.replace(/^@\//, 'src/')
	return node.specifiers.map(one => {
		const name = one.type === 'ImportSpecifier' && one.imported.type === 'Identifier' ? one.imported.name : one.type
		return [one.local.name, `${name} of ${module}`]
	})
}

/** Also what those use in turn, in the order it is met, so that two copies give the same text. */
function usedBy(name: string, own: ReadonlyMap<string, string>, imported: ReadonlyMap<string, string>): string {
	const met = new Set([name])
	for (const one of met) {
		for (const word of (own.get(one) ?? '').match(/[\w$]+/g) ?? []) {
			if (own.has(word) || imported.has(word)) {
				met.add(word)
			}
		}
	}
	return [...met]
		.slice(1)
		.map(one => own.get(one) ?? imported.get(one))
		.join('\n')
}

type Part = { readonly kind: Kind; readonly name: string; readonly part: Node; readonly start: number }

function namedParts(node: Node): Part[] {
	const { start } = node
	if (node.type === 'FunctionDeclaration') {
		return node.id === null ? [] : [{ kind: 'function', name: node.id.name, part: node, start }]
	}
	if (node.type === 'TSTypeAliasDeclaration') {
		const { id, typeAnnotation } = node
		return isOwnType(id.name, typeAnnotation) ? [] : [{ kind: 'type', name: id.name, part: typeAnnotation, start }]
	}
	if (node.type === 'TSInterfaceDeclaration') {
		const { id, body } = node
		return isOwnType(id.name, body) ? [] : [{ kind: 'type', name: id.name, part: body, start }]
	}
	if (node.type !== 'VariableDeclaration') {
		return []
	}
	return node.declarations.flatMap(({ id, init, start: from }) =>
		id.type !== 'Identifier' || init === null || OWN_VALUES.has(init.type)
			? []
			: [{ kind: FUNCTIONS.has(init.type) ? 'function' : 'value', name: id.name, part: init, start: from }],
	)
}

const FUNCTIONS: ReadonlySet<string> = new Set(['ArrowFunctionExpression', 'FunctionExpression'])
const OWN_VALUES: ReadonlySet<string> = new Set(['Literal', 'NewExpression', 'TemplateLiteral'])

function isOwnType(name: string, type: Node): boolean {
	if (name.endsWith('Props')) {
		return true
	}
	const fields = type.type === 'TSTypeLiteral' ? type.members : type.type === 'TSInterfaceBody' ? type.body : null
	return fields !== null && fields.length < FEWEST_FIELDS
}

/** A space in these is part of what the code does. */
const TEXTS: ReadonlySet<string> = new Set(['Literal', 'TemplateElement', 'JSXText'])
/** Stands for a text while the code around it is made the same. No code has this sign. */
const TEXT_HERE = '\u0000'

/** The code without its comments, its spaces and its own name. Texts in it stay as they are. */
function codeOf({ source, comments }: ParsedFile, node: Node, name: string): string {
	const { start, end } = node
	const spans = comments
		.filter(span => span.start >= start && span.end <= end)
		.map(span => ({ start: span.start, end: span.end, isText: false }))
	const texts: string[] = []
	walk(node, inner => {
		if (TEXTS.has(inner.type)) {
			spans.push({ start: inner.start, end: inner.end, isText: true })
		}
	})
	let code = ''
	let from = start
	for (const span of spans.toSorted((a, b) => a.start - b.start)) {
		code += source.slice(from, span.start) + (span.isText ? TEXT_HERE : ' ')
		from = span.end
		if (span.isText) {
			// Line breaks in JSX are layout, and how deep it sits says nothing.
			texts.push(source.slice(span.start, span.end).replace(/\s*\n\s*/g, '\n'))
		}
	}
	return `${code}${source.slice(from, end)}`
		.replace(/\s+/g, ' ')
		.replace(/ ?([{}()[\],;:<>=|&?]) ?/g, '$1')
		.replace(new RegExp(`(?<![\\w$.])${name.replaceAll('$', '\\$')}(?![\\w$])`, 'g'), '_')
		.trim()
		.replaceAll(TEXT_HERE, () => texts.shift() ?? '')
}

const APP_FIX =
	'Keep one and import it: in the folder both files are in, in the domain it is about, or in src/utils or src/lib when several domains need it.'
const TESTS_FIX =
	"Keep one and import it: in the folder's or the domain's __tests__/support/, or in src/testing/ when several domains need it."

function repeated({ name, file, line }: Declaration, first: Declaration): Finding {
	const other = first.name === name ? first.file : `${first.name} in ${first.file}`
	return {
		rule: 'structure/repeated-code',
		file,
		line,
		message: `${name} is the same code as ${first.name === name ? `in ${other}` : other}.`,
		fix: isForTests(file) ? TESTS_FIX : APP_FIX,
	}
}
