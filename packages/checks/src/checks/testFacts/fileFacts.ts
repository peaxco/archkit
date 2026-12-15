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

type Fake = { readonly module: string | null; readonly line: number }

function fakeFacts(parsed: ParsedFile): Finding[] {
	const fakes: Fake[] = []
	walk(parsed.program, node => {
		const fake = readFake(node)
		if (fake !== null) {
			fakes.push({ ...fake, line: parsed.lineAt(node.start) })
		}
	})
	const ours = fakes.flatMap(({ module, line }) => {
		if (module === null || !OWN_MODULE.test(module)) {
			return []
		}
		const message = `${module} is our own code, but the test replaces it.`
		const fix = 'Use the real one. Fake only the network, time, or another company.'
		return [fact(parsed, line, 'fakes-own-code', message, fix)]
	})
	if (fakes.length < MANY_FAKES) {
		return ours
	}
	const fix = 'Test through a public way in, with fewer of them.'
	return [...ours, fact(parsed, 1, 'many-fakes', `${fakes.length} fakes in one file.`, fix)]
}

/** vi.fn(), vi.spyOn(...) or vi.mock('module') */
function readFake(node: Node): Pick<Fake, 'module'> | null {
	if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') {
		return null
	}
	const { object, property } = node.callee
	if (object.type !== 'Identifier' || object.name !== 'vi' || property.type !== 'Identifier') {
		return null
	}
	if (!FAKES.has(property.name)) {
		return null
	}
	return { module: property.name.endsWith('ock') ? textOf(node.arguments[0]) : null }
}

function textOf(node: Node | undefined): string | null {
	return node?.type === 'Literal' && typeof node.value === 'string' ? node.value : null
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
