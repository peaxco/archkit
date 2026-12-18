import { parseFile, walk, withoutType } from '../../lib/ast.ts'
import { locate } from '../../lib/location.ts'
import { isForTests } from '../../lib/project.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/** An entry of a list, or of an object by a name that is known only while the code runs. */
const ANY = '*'

type Field = { readonly name: string; readonly line: number; readonly path: readonly string[] }

/**
 * Fields of a domain's constants that only tests read. They are found by name, so a field with the name of another one
 * that is read isn't. Nor is one of an object that is handed on whole, such as the options of a library: who gets it may
 * read it.
 */
export function checkTestOnlyFields(root: string, files: readonly string[]): Finding[] {
	const parsed = files.filter(file => /\.[cm]?[jt]sx?$/.test(file)).map(file => parseFile(root, file))
	const tests = parsed.filter(({ file }) => isForTests(file))
	const code = parsed.filter(({ file }) => !isForTests(file))
	const readByTests = namesRead(tests)
	const readByCode = namesRead(code)
	return code
		.filter(({ file }) => isConstants(file))
		.flatMap(target =>
			constantsOf(target).flatMap(({ name, value }) => {
				const unread = fieldsOf(value, target).filter(
					field => readByTests.has(field.name) && !readByCode.has(field.name),
				)
				if (unread.length === 0) {
					return []
				}
				const handed = handedOn(namesOf(name, code), code)
				// The same field of several entries is one mistake, and the code that gets one entry may read it.
				return [...Map.groupBy(unread, field => field.name).values()].flatMap(([field, ...same]) =>
					field === undefined ||
					[field, ...same].some(({ path }) => handed.some(start => isInside(path, start)))
						? []
						: [finding(target.file, field, name)],
				)
			}),
		)
}

function isInside(path: readonly string[], start: readonly string[]): boolean {
	return start.every((part, index) => part === ANY || path[index] === ANY || part === path[index])
}

function finding(file: string, { name, line }: Field, constant: string): Finding {
	return {
		rule: 'layers/only-tests-read-it',
		file,
		line,
		message: `Only tests read "${name}" of ${constant}, so no code needs it.`,
		fix: 'Delete the field and what tests it, or use it.',
	}
}

function isConstants(file: string): boolean {
	const location = locate(file)
	return location.kind === 'domainFolder' && location.folder === 'constants'
}

/** value.name, value['name'], <value.name /> and const { name } = value. */
function namesRead(files: readonly ParsedFile[]): ReadonlySet<string> {
	const names = new Set<string>()
	for (const { program } of files) {
		walk(program, node => {
			if (node.type === 'MemberExpression') {
				names.add(memberName(node) ?? '')
			}
			if (node.type === 'JSXMemberExpression') {
				names.add(node.property.name)
			}
			if (node.type === 'ObjectPattern') {
				for (const property of node.properties) {
					names.add(property.type === 'Property' ? keyName(property.key) : '')
				}
			}
		})
	}
	return names
}

function memberName(node: Extract<Node, { type: 'MemberExpression' }>): string | null {
	const { property } = node
	if (!node.computed) {
		return property.type === 'Identifier' ? property.name : null
	}
	return property.type === 'Literal' && typeof property.value === 'string' ? property.value : null
}

export function keyName(key: Node): string {
	if (key.type === 'Identifier') {
		return key.name
	}
	return key.type === 'Literal' ? String(key.value) : ''
}

/** The objects and lists a file exports. */
function constantsOf({ program }: ParsedFile): { readonly name: string; readonly value: Node }[] {
	return program.body
		.flatMap(node =>
			node.type === 'ExportNamedDeclaration' && node.declaration?.type === 'VariableDeclaration'
				? node.declaration.declarations
				: [],
		)
		.flatMap(({ id, init }) => {
			const value = init === null ? null : withoutType(init)
			return id.type === 'Identifier' && (value?.type === 'ObjectExpression' || value?.type === 'ArrayExpression')
				? [{ name: id.name, value }]
				: []
		})
}

/** Every field in the value, with the names that lead to it. */
function fieldsOf(value: Node, parsed: ParsedFile, path: readonly string[] = []): Field[] {
	const node = withoutType(value)
	if (node.type === 'ArrayExpression') {
		return node.elements.flatMap(element => (element === null ? [] : fieldsOf(element, parsed, [...path, ANY])))
	}
	if (node.type !== 'ObjectExpression') {
		return []
	}
	return node.properties.flatMap(property => {
		if (property.type !== 'Property' || property.computed) {
			return []
		}
		const name = keyName(property.key)
		const inside = [...path, name]
		return [
			{ name, line: parsed.lineAt(property.start), path: inside },
			...fieldsOf(property.value, parsed, inside),
		]
	})
}

/** The constant's name, and those it gets elsewhere, as in import { LIMITS as limits }. */
function namesOf(constant: string, files: readonly ParsedFile[]): ReadonlySet<string> {
	const renamed = files.flatMap(({ program }) => program.body.flatMap(renames))
	const names = new Set([constant])
	// A name added here is visited too, so one that is passed on twice is followed.
	for (const name of names) {
		for (const { from, to } of renamed) {
			if (from === name) {
				names.add(to)
			}
		}
	}
	return names
}

function renames(node: Node): { readonly from: string; readonly to: string }[] {
	if (node.type === 'ImportDeclaration') {
		return node.specifiers.flatMap(one =>
			one.type === 'ImportSpecifier' ? [{ from: keyName(one.imported), to: one.local.name }] : [],
		)
	}
	return node.type === 'ExportNamedDeclaration'
		? node.specifiers.map(({ local, exported }) => ({ from: keyName(local), to: keyName(exported) }))
		: []
}

/**
 * The parts of the constant that the code uses as a whole, each as the names that lead to it: [] for send(NAME), ['a'] for
 * send(NAME.a). NAME.map(...) is a call of its own, so the function in it reads the fields by name.
 */
function handedOn(constants: ReadonlySet<string>, files: readonly ParsedFile[]): (readonly string[])[] {
	const found: (readonly string[])[] = []
	const visit = (node: Node, parent: Node | null) => {
		if (node.type === 'ImportDeclaration' || node.type === 'ExportSpecifier' || node.type === 'TSTypeQuery') {
			return
		}
		const path = pathFrom(constants, node)
		if (path !== null) {
			if (!isCallee(node, parent) && !isDeclaration(node, parent)) {
				found.push(path)
			}
			for (const name of computedNames(node)) {
				visit(name, node)
			}
			return
		}
		for (const child of childrenOf(node)) {
			visit(child, node)
		}
	}
	for (const { program } of files) {
		visit(program, null)
	}
	return found
}

/** key for NAME[key].a: the constant can be in there as well. */
function computedNames(node: Node): Node[] {
	if (node.type !== 'MemberExpression') {
		return []
	}
	return [...computedNames(node.object), ...(node.computed ? [node.property] : [])]
}

/** ['a', '*', 'b'] for NAME.a[key].b, or null when the node is something else. */
function pathFrom(constants: ReadonlySet<string>, node: Node): string[] | null {
	if (node.type === 'Identifier') {
		return constants.has(node.name) ? [] : null
	}
	if (node.type !== 'MemberExpression') {
		return null
	}
	const before = pathFrom(constants, node.object)
	return before === null ? null : [...before, memberName(node) ?? ANY]
}

function isCallee(node: Node, parent: Node | null): boolean {
	return node.type === 'MemberExpression' && parent?.type === 'CallExpression' && parent.callee === node
}

function isDeclaration(node: Node, parent: Node | null): boolean {
	return parent?.type === 'VariableDeclarator' && parent.id === node
}

function childrenOf(node: Node): Node[] {
	const children: Node[] = []
	walk(
		node,
		child => {
			if (child !== node) {
				children.push(child)
			}
		},
		child => child === node,
	)
	return children
}
