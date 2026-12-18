import { parseFile, walk } from '../../lib/ast.ts'
import { ownFakes } from '../testFacts/fileFacts.ts'
import { readTests } from '../testFacts/readTests.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

const BLOCKS = new Set(['describe', 'it', 'suite', 'test'])
/** The condition with which nothing runs. */
const NEVER = new Map([
	['skipIf', true],
	['runIf', false],
])

/**
 * Tests that no bug can make fail. They count as tests, so whoever reads the report thinks that something is protected. A
 * test without any check is fallow's to find.
 */
export function checkEmptyTests(root: string, files: readonly string[]): Finding[] {
	return files
		.map(file => parseFile(root, file))
		.flatMap(parsed => [...fakes(parsed), ...constants(parsed), ...neverRun(parsed)])
}

function fakes(parsed: ParsedFile): Finding[] {
	return ownFakes(parsed).map(({ module, line }) => ({
		rule: 'structure/fakes-own-code',
		file: parsed.file,
		line,
		message: `The test replaces ${module}, which is our own code, so it passes when the real one is broken.`,
		fix: 'Use the real one. Fake only what you can’t run: the network, time or another company’s package.',
	}))
}

function constants(parsed: ParsedFile): Finding[] {
	return readTests(parsed)
		.filter(({ checks }) => checks === 'onlyConstants')
		.map(({ name, line }) => ({
			rule: 'structure/checks-a-constant',
			file: parsed.file,
			line,
			message: `"${name}" only checks values that the test itself writes out, so it says nothing about our code.`,
			fix: 'Check what our code gave back or changed. That it doesn’t throw is expect(() => …).not.toThrow().',
		}))
}

function neverRun(parsed: ParsedFile): Finding[] {
	const lines: number[] = []
	walk(parsed.program, node => {
		if (isNeverRun(node)) {
			lines.push(parsed.lineAt(node.start))
		}
	})
	return lines.map(line => ({
		rule: 'structure/always-skipped',
		file: parsed.file,
		line,
		message: 'This condition is written out, so the test never runs.',
		fix: 'Run it, delete it, or ask for what it really needs, such as it.skipIf(!HAS_DOCKER).',
	}))
}

/** it.skipIf(true) and describe.runIf(false), also behind another modifier. Biome reports it.skip. */
function isNeverRun(node: Node): boolean {
	if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') {
		return false
	}
	const { object, property } = node.callee
	const never = property.type === 'Identifier' ? NEVER.get(property.name) : undefined
	const [condition] = node.arguments
	return (
		never !== undefined &&
		condition?.type === 'Literal' &&
		Boolean(condition.value) === never &&
		startsBlock(object)
	)
}

function startsBlock(node: Node): boolean {
	return node.type === 'MemberExpression'
		? startsBlock(node.object)
		: node.type === 'Identifier' && BLOCKS.has(node.name)
}
