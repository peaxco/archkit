import { parseFile, walk, withoutType } from '../../lib/ast.ts'
import { isForTests } from '../../lib/project.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

import { keyName } from './testOnlyFields.ts'

type Option = { readonly name: string; readonly line: number }

/** A function with an argument that has fields a caller may leave out. */
type Taker = {
	readonly name: string
	readonly file: string
	readonly argument: number
	readonly options: readonly Option[]
}

/** What one call passes. With "unsure", it may pass more than these, such as the fields of an object from elsewhere. */
type Passed = { readonly names: ReadonlySet<string>; readonly sureness: 'all' | 'unsure' }

/**
 * Optional fields that only tests pass, such as a fake fetch. The app then never runs what the tests do. A function is
 * only judged when every use of it in the app is a call that says what it passes. One that a published file exports is not
 * judged: nobody here knows what other packages pass.
 */
export function checkTestOnlyOptions(
	root: string,
	files: readonly string[],
	published: ReadonlySet<string> = new Set(),
): Finding[] {
	const parsed = files.filter(file => /\.[cm]?[jt]sx?$/.test(file)).map(file => parseFile(root, file))
	const app = parsed.filter(({ file }) => !isForTests(file))
	const tests = parsed.filter(({ file }) => isForTests(file))
	const known = new Set(
		app
			.filter(({ file }) => published.has(file))
			.flatMap(({ exports }) => exports.flatMap(({ name, local }) => [name, local])),
	)
	const takers = app
		.filter(({ file }) => file.startsWith('src/'))
		.flatMap(takersIn)
		.filter(({ name }) => !known.has(name))
	return takers
		.filter(one => takers.every(other => other.name !== one.name || other.file === one.file))
		.flatMap(taker => {
			const passed = app.flatMap(file => passedIn(taker, file))
			if (passed.length === 0 || passed.some(({ sureness }) => sureness === 'unsure')) {
				return []
			}
			const inTests = tests.flatMap(file => passedIn(taker, file))
			const isIn = (calls: readonly Passed[], name: string) => calls.some(({ names }) => names.has(name))
			return taker.options
				.filter(({ name }) => !isIn(passed, name) && isIn(inTests, name))
				.map(option => finding(taker, option))
		})
}

function finding(taker: Taker, { name, line }: Option): Finding {
	return {
		rule: 'layers/only-tests-pass-it',
		file: taker.file,
		line,
		message: `Only tests pass "${name}" to ${taker.name}, so the app never runs what they test.`,
		fix: "Delete the option. The tests can replace what it stands for, such as vi.spyOn(globalThis, 'fetch') or vi.useFakeTimers().",
	}
}

function takersIn(parsed: ParsedFile): Taker[] {
	return parsed.program.body
		.flatMap(node =>
			node.type === 'ExportNamedDeclaration' && node.declaration !== null ? functionsOf(node.declaration) : [],
		)
		.flatMap(({ name, parameters }) =>
			parameters.flatMap((parameter, argument) => {
				const options = optionsOf(parameter, parsed)
				return options.length === 0 ? [] : [{ name, file: parsed.file, argument, options }]
			}),
		)
}

type Declared = { readonly name: string; readonly parameters: readonly Node[] }

function functionsOf(node: Node): Declared[] {
	if (node.type === 'FunctionDeclaration') {
		return node.id === null ? [] : [{ name: node.id.name, parameters: node.params }]
	}
	if (node.type !== 'VariableDeclaration') {
		return []
	}
	return node.declarations.flatMap(({ id, init }) =>
		id.type === 'Identifier' && init?.type === 'ArrowFunctionExpression'
			? [{ name: id.name, parameters: init.params }]
			: [],
	)
}

/** The fields with a question mark, of a type written in place or in the same file. */
function optionsOf(parameter: Node, parsed: ParsedFile): Option[] {
	const target = parameter.type === 'AssignmentPattern' ? parameter.left : parameter
	if (target.type !== 'Identifier' && target.type !== 'ObjectPattern') {
		return []
	}
	const type = target.typeAnnotation?.typeAnnotation
	return type === undefined
		? []
		: membersOf(type, parsed).flatMap(member =>
				member.type === 'TSPropertySignature' && member.optional && !member.computed
					? [{ name: keyName(member.key), line: parsed.lineAt(member.start) }]
					: [],
			)
}

function membersOf(type: Node, { program }: ParsedFile): readonly Node[] {
	if (type.type === 'TSTypeLiteral') {
		return type.members
	}
	if (type.type !== 'TSTypeReference' || type.typeName.type !== 'Identifier') {
		return []
	}
	const { name } = type.typeName
	return program.body.flatMap(statement => {
		const node =
			statement.type === 'ExportNamedDeclaration' && statement.declaration !== null
				? statement.declaration
				: statement
		if (node.type === 'TSInterfaceDeclaration' && node.id.name === name) {
			return node.body.body
		}
		return node.type === 'TSTypeAliasDeclaration' &&
			node.id.name === name &&
			node.typeAnnotation.type === 'TSTypeLiteral'
			? node.typeAnnotation.members
			: []
	})
}

const UNSURE: Passed = { names: new Set(), sureness: 'unsure' }

/** What each use of the function in a file passes. A use that is no call, such as handing it on, may pass anything. */
function passedIn({ name, file, argument }: Taker, parsed: ParsedFile): Passed[] {
	if (parsed.file !== file && !importedNames(parsed).has(name)) {
		return isReachedOtherwise(name, parsed) ? [UNSURE] : []
	}
	const passed: Passed[] = []
	const called = new Set<Node>()
	walk(parsed.program, node => {
		if (node.type === 'CallExpression' && isNamed(node.callee, name)) {
			called.add(node.callee)
			passed.push(passedBy(node.arguments, argument, { name, parsed }))
		} else if (node.type === 'ImportSpecifier' && node.local.name !== keyName(node.imported)) {
			if (keyName(node.imported) === name) {
				passed.push(UNSURE)
			}
		} else {
			for (const part of namesOnly(node)) {
				called.add(part)
			}
			if (isNamed(node, name) && !called.has(node)) {
				passed.push(UNSURE)
			}
		}
	})
	return passed
}

function isNamed(node: Node, name: string): boolean {
	return node.type === 'Identifier' && node.name === name
}

function importedNames({ program }: ParsedFile): ReadonlySet<string> {
	return new Set(
		program.body.flatMap(node =>
			node.type === 'ImportDeclaration'
				? node.specifiers.flatMap(one => (one.type === 'ImportSpecifier' ? [keyName(one.imported)] : []))
				: [],
		),
	)
}

const OWN_MODULE = /^(?:\.|@\/)/

/**
 * As a part of a whole module of ours, from import * as or import(), or passed on under another name. What such a call
 * passes isn't looked up.
 */
function isReachedOtherwise(name: string, { program }: ParsedFile): boolean {
	let isWhole = false
	let isMentioned = false
	let isRenamed = false
	walk(program, node => {
		isWhole ||= importsWhole(node)
		isMentioned ||= isNamed(node, name)
		isRenamed ||= node.type === 'ExportSpecifier' && keyName(node.local) === name && keyName(node.exported) !== name
	})
	return isRenamed || (isWhole && isMentioned)
}

function importsWhole(node: Node): boolean {
	if (node.type !== 'ImportDeclaration') {
		return node.type === 'ImportExpression'
	}
	return OWN_MODULE.test(node.source.value) && node.specifiers.some(({ type }) => type === 'ImportNamespaceSpecifier')
}

/** The parts of a node that name something without using it. */
function namesOnly(node: Node): readonly Node[] {
	if (node.type === 'MemberExpression') {
		return node.computed ? [] : [node.property]
	}
	if (node.type === 'Property') {
		return node.computed || node.shorthand ? [] : [node.key]
	}
	return namesListed(node)
}

/** In an import, an export, a declaration or typeof. */
function namesListed(node: Node): readonly Node[] {
	if (node.type === 'ImportSpecifier') {
		return [node.imported, node.local]
	}
	if (node.type === 'ExportSpecifier') {
		return [node.local, node.exported]
	}
	if (node.type === 'FunctionDeclaration') {
		return node.id === null ? [] : [node.id]
	}
	if (node.type === 'VariableDeclarator') {
		return [node.id]
	}
	return node.type === 'TSTypeQuery' ? [node.exprName] : []
}

/** The function that is called, and the file with the call. */
type Call = { readonly name: string; readonly parsed: ParsedFile }

function passedBy(args: readonly Node[], argument: number, call: Call): Passed {
	if (args.slice(0, argument + 1).some(({ type }) => type === 'SpreadElement')) {
		return UNSURE
	}
	const given = args[argument]
	return given === undefined ? { names: new Set(), sureness: 'all' } : fieldsOf(given, call)
}

function fieldsOf(value: Node, call: Call): Passed {
	const node = withoutType(value)
	if (node.type === 'Identifier') {
		const [object, ...others] = objectsNamed(node.name, call.parsed)
		return object === undefined || others.length > 0 || mayChange(node.name, call) ? UNSURE : fieldsOf(object, call)
	}
	if (node.type === 'ConditionalExpression') {
		return together([fieldsOf(node.consequent, call), fieldsOf(node.alternate, call)])
	}
	if (node.type !== 'ObjectExpression') {
		return UNSURE
	}
	return together(
		node.properties.map(property => {
			if (property.type === 'SpreadElement') {
				return fieldsOf(property.argument, call)
			}
			return property.computed ? UNSURE : { names: new Set([keyName(property.key)]), sureness: 'all' }
		}),
	)
}

function together(parts: readonly Passed[]): Passed {
	return {
		names: new Set(parts.flatMap(({ names }) => [...names])),
		sureness: parts.every(({ sureness }) => sureness === 'all') ? 'all' : 'unsure',
	}
}

/** Whether the file sets something on the object after it is made, or gives it to another function that may. */
function mayChange(object: string, { name, parsed }: Call): boolean {
	const isObject = (node: Node): boolean =>
		isNamed(node, object) || (node.type === 'MemberExpression' && isObject(node.object))
	let isChanged = false
	walk(parsed.program, node => {
		isChanged ||= node.type === 'AssignmentExpression' && isObject(node.left)
		isChanged ||= node.type === 'CallExpression' && !isNamed(node.callee, name) && node.arguments.some(isObject)
	})
	return isChanged
}

/** The objects that a file declares under this name. A name that is also something else stays unsure. */
function objectsNamed(name: string, { program }: ParsedFile): Node[] {
	const found: Node[] = []
	walk(program, node => {
		if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.id.name === name) {
			const value = node.init === null ? null : withoutType(node.init)
			if (value?.type === 'ObjectExpression') {
				found.push(value)
			}
		}
	})
	return found
}
