import { walk, withoutType } from '../../lib/ast.ts'
import type { Node } from '../../lib/ast.ts'

const PARSERS: ReadonlySet<string> = new Set(['parse', 'parseAsync', 'safeParse', 'safeParseAsync'])

/** Whether the expression that ends here in the file is a schema. The types know. */
export type IsSchema = (end: number) => boolean

/** The first use of this name outside the arguments of a schema. */
export function usedUnchecked(name: string, body: Node, isSchema: IsSchema): Node | null {
	const found: Node[] = []
	const search = (root: Node) => {
		const names = new Set<Node>()
		walk(
			root,
			node => {
				const property = nameOnly(node)
				if (property !== null) {
					names.add(property)
				}
				if (node.type === 'Identifier' && node.name === name && !names.has(node)) {
					found.push(node)
				}
				if (isParsing(node, isSchema)) {
					callsBeforeSchema(node, name).forEach(search)
				}
			},
			node => !isParsing(node, isSchema),
		)
	}
	search(body)
	return found[0] ?? null
}

/** input.id reads "input", and "id" is only a name. So is the key in { id: 1 }. */
function nameOnly(node: Node): Node | null {
	if (node.type === 'MemberExpression' && !node.computed) {
		return node.property
	}
	return node.type === 'Property' && !node.computed && !node.shorthand ? node.key : null
}

type Call = Extract<Node, { type: 'CallExpression' }>

function isParsing(node: Node, isSchema: IsSchema): node is Call {
	if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') {
		return false
	}
	const { object, property } = node.callee
	if (property.type !== 'Identifier' || !PARSERS.has(property.name)) {
		return false
	}
	const [first] = node.arguments
	// Zod also has z.parse(schema, input).
	return isSchema(withoutType(object).end) || (first !== undefined && isSchema(first.end))
}

/** What only gives the argument another form, such as Object.fromEntries(form), so that a schema can read it. */
const RESHAPING: ReadonlySet<string> = new Set([
	...['Boolean', 'Date', 'JSON', 'Number', 'Object', 'String', 'URLSearchParams'],
])

/** The calls that run before the schema does, and get the argument as it came: schema.parse(await load(id)). */
function callsBeforeSchema({ arguments: given }: Call, name: string): Node[] {
	const passesOn = (node: Node) => {
		const callee = calleeOf(node)
		if (callee === null) {
			return false
		}
		const start = startOf(callee)
		// form.get('name') only reads it, but ids.map(load) hands it to load.
		return start === name ? !readsOnly(node) : !RESHAPING.has(start)
	}
	const calls: Node[] = []
	for (const argument of given) {
		walk(
			argument,
			node => {
				if (passesOn(node)) {
					calls.push(node)
				}
			},
			node => !passesOn(node),
		)
	}
	return calls
}

function readsOnly(node: Node): boolean {
	return node.type === 'CallExpression' && node.arguments.every(({ type }) => type === 'Literal')
}

function calleeOf(node: Node): Node | null {
	if (node.type === 'CallExpression' || node.type === 'NewExpression') {
		return node.callee
	}
	return node.type === 'TaggedTemplateExpression' ? node.tag : null
}

/** "input" of input.get, and "Object" of Object.fromEntries. */
function startOf(callee: Node): string {
	if (callee.type === 'MemberExpression') {
		return startOf(callee.object)
	}
	return callee.type === 'Identifier' ? callee.name : ''
}
