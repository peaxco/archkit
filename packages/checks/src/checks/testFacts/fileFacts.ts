import { walk } from '../../lib/ast.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

import { readTests } from './readTests.ts'

const MANY_FAKES = 4
const OWN_MODULE = /^(\.|@\/)/
const TEST_HELPERS = /(^@\/testing\/|\/support\/)/
const FAKES = new Set(['fn', 'spyOn', 'mock', 'doMock'])
const SNAPSHOTS = new Set(['toMatchSnapshot', 'toMatchInlineSnapshot', 'toMatchFileSnapshot'])

export function fileFacts(parsed: ParsedFile): Finding[] {
	return [...assertionFacts(parsed), ...fakeFacts(parsed), ...subjectFacts(parsed)]
}

function assertionFacts(parsed: ParsedFile): Finding[] {
	return readTests(parsed).flatMap(({ name, line, matchers }) => {
		if (matchers.length === 0) {
			return [
				fact(
					parsed,
					line,
					'no-assertion',
					`"${name}" checks nothing.`,
					'Check the result, or delete the test.',
				),
			]
		}
		if (!matchers.every(matcher => SNAPSHOTS.has(matcher))) {
			return []
		}
		return [
			fact(
				parsed,
				line,
				'snapshot-only',
				`"${name}" only compares with a saved copy.`,
				'Check the part that matters, so that a failure says what is wrong.',
			),
		]
	})
}

type Fake = {
	readonly module: string | null
	readonly keepsTheReal: 'yes' | 'no'
	readonly line: number
}

function fakeFacts(parsed: ParsedFile): Finding[] {
	const ours = ownFakes(parsed).map(({ module, line }) =>
		fact(
			parsed,
			line,
			'fakes-own-code',
			`${module} is our own code, but the test replaces it.`,
			'Use the real one. Fake only the network, time, or another company.',
		),
	)
	const { length } = fakesIn(parsed)
	if (length < MANY_FAKES) {
		return ours
	}
	const fix = 'Test through a public way in, with fewer of them.'
	return [...ours, fact(parsed, 1, 'many-fakes', `${length} fakes in one file.`, fix)]
}

/** Modules of the project that the file replaces. { spy: true } only watches the real one. */
export function ownFakes(parsed: ParsedFile): { readonly module: string; readonly line: number }[] {
	return fakesIn(parsed).flatMap(({ module, keepsTheReal, line }) =>
		module !== null && OWN_MODULE.test(module) && keepsTheReal === 'no' ? [{ module, line }] : [],
	)
}

function fakesIn(parsed: ParsedFile): Fake[] {
	const fakes: Fake[] = []
	walk(parsed.program, node => {
		const fake = readFake(node)
		if (fake !== null) {
			fakes.push({ ...fake, line: parsed.lineAt(node.start) })
		}
	})
	return fakes
}

function readFake(node: Node): Omit<Fake, 'line'> | null {
	const name = node.type === 'CallExpression' ? fakeName(node.callee) : null
	if (node.type !== 'CallExpression' || name === null) {
		return null
	}
	const [module, options] = node.arguments
	return {
		module: name.endsWith('ock') ? textOf(module) : null,
		keepsTheReal: options !== undefined && isSpy(options) ? 'yes' : 'no',
	}
}

/** The name in vi.fn(), vi.spyOn(...), vi.mock('module') and vi.mock(import('module')) */
function fakeName(callee: Node): string | null {
	if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier') {
		return null
	}
	const isVi = callee.object.type === 'Identifier' && callee.object.name === 'vi'
	return isVi && FAKES.has(callee.property.name) ? callee.property.name : null
}

function textOf(node: Node | undefined): string | null {
	if (node?.type === 'ImportExpression') {
		return textOf(node.source)
	}
	return node?.type === 'Literal' && typeof node.value === 'string' ? node.value : null
}

function isSpy(options: Node): boolean {
	return (
		options.type === 'ObjectExpression' &&
		options.properties.some(
			property =>
				property.type === 'Property' &&
				property.key.type === 'Identifier' &&
				property.key.name === 'spy' &&
				property.value.type === 'Literal' &&
				property.value.value === true,
		)
	)
}

/** End-to-end tests reach the app through the browser, so they import nothing. */
function subjectFacts(parsed: ParsedFile): Finding[] {
	if (parsed.file.endsWith('.e2e.ts')) {
		return []
	}
	const isOurs = ({ specifier }: { readonly specifier: string }) => OWN_MODULE.test(specifier)
	const isSubject = ({ specifier }: { readonly specifier: string }) =>
		!TEST_HELPERS.test(specifier) || specifier.endsWith('/createTestApp.ts')
	if (parsed.imports.filter(isOurs).some(isSubject)) {
		return []
	}
	return [
		fact(parsed, 1, 'tests-nothing-of-ours', 'It imports no code of this project.', 'Test our code, or delete it.'),
	]
}

function fact(parsed: ParsedFile, line: number, name: string, message: string, fix: string): Finding {
	return { rule: `tests/${name}`, file: parsed.file, line, message, fix }
}
