import { parseFile, walk } from '../../lib/ast.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/** A shorter text is often the same by chance, such as "The user was not found." */
const SHORTEST = 40
/** Two files can mean two things with one sentence. From the third on, a change to it will miss one. */
const FEWEST_FILES = 3
/** An address, a hash or a URL has no words. It is a value, and a typo in one of its copies is what tests find. */
const HAS_WORDS = /\S\s+\S+\s+\S/
/** The paths of icons look like texts and are none. */
const NO_TEXT_ATTRIBUTES: ReadonlySet<string> = new Set(['d', 'points', 'viewBox'])
/** className, wrapperClassName, classNames */
const CLASS_FIELD = /class(?:es|names?)?$/i
/** Functions that put class names together, by the names their packages give them. */
const CLASS_FUNCTIONS: ReadonlySet<string> = new Set([
	'classNames',
	'clsx',
	'cn',
	'cva',
	'cx',
	'tv',
	'twJoin',
	'twMerge',
])
/** gap-2, hover:underline, w-[3rem], -mt-1 */
const CLASS_NAME = /^[!-]?[a-z][a-z0-9]*(?:[-:/[][^\s,;.!?]*)+$/

type Text = { readonly text: string; readonly file: string; readonly line: number }

/** A sentence that three or more files write out, such as the description of one answer of every route. */
export function checkRepeatedTexts(root: string, files: readonly string[]): Finding[] {
	const texts = files.toSorted().flatMap(file => textsIn(parseFile(root, file)))
	return [...Map.groupBy(texts, ({ text }) => text).values()].flatMap(same => {
		const [first] = same
		const others = [...new Set(same.map(({ file }) => file))].slice(1)
		return first === undefined || others.length + 1 < FEWEST_FILES ? [] : [repeated(first, others)]
	})
}

function textsIn({ file, program, lineAt }: ParsedFile): Text[] {
	const texts: Text[] = []
	walk(
		program,
		node => {
			const text = textOf(node)
			if (text !== null && text.length >= SHORTEST && HAS_WORDS.test(text) && !isClassList(text)) {
				texts.push({ text, file, line: lineAt(node.start) })
			}
		},
		node => !isNoText(node),
	)
	return texts
}

function textOf(node: Node): string | null {
	if (node.type === 'Literal') {
		return typeof node.value === 'string' ? node.value : null
	}
	return node.type === 'TemplateLiteral' && node.expressions.length === 0
		? (node.quasis[0]?.value.cooked ?? null)
		: null
}

function isNoText(node: Node): boolean {
	if (node.type === 'JSXAttribute') {
		const { name } = node.name
		return typeof name === 'string' && (NO_TEXT_ATTRIBUTES.has(name) || CLASS_FIELD.test(name))
	}
	if (node.type === 'CallExpression') {
		return node.callee.type === 'Identifier' && CLASS_FUNCTIONS.has(node.callee.name)
	}
	return node.type === 'Property' && node.key.type === 'Identifier' && CLASS_FIELD.test(node.key.name)
}

/** Class names in a constant of their own. A sentence has a word with a hyphen here and there, not every second one. */
function isClassList(text: string): boolean {
	const words = text.trim().split(/\s+/)
	return words.filter(word => CLASS_NAME.test(word)).length * 2 >= words.length
}

function repeated({ text, file, line }: Text, others: readonly string[]): Finding {
	const [second = '', ...more] = others
	const rest = more.length === 0 ? '' : ` and ${more.length} more`
	return {
		rule: 'structure/repeated-text',
		file,
		line,
		message: `"${text.slice(0, 60)}${text.length > 60 ? '…' : ''}" is also written out in ${second}${rest}.`,
		fix: 'Write it once, together with what always goes with it, such as the whole answer of a route, and import that.',
	}
}
