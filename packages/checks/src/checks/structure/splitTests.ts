import path from 'node:path'

import { parseFile, walk } from '../../lib/ast.ts'
import { CONSTANTS_FILE } from '../../lib/location.ts'
import { isTestFile } from '../../lib/project.ts'
import type { ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/** The most lines a file may have. Biome refuses a longer one, so tests that don't fit in one file stay split. */
const MOST_LINES = 300

/** <topic>.test.ts and <topic>.prop.test.ts. Each kind has its own tool or its own run, so kinds are never merged. */
const TEST = /^(?<topic>[^.]+)(?<kind>(?:\.(?:prop|live|visual))?\.test\.tsx?)$/

type Test = {
	readonly file: string
	readonly kind: string
	readonly source: string
	readonly lines: number
	/** What holds for every test of the file. Tests that need something else can't move in. */
	readonly setting: string
}

/**
 * Several test files about one source file, such as one for each function in it. The tests follow the topics of the code,
 * so a person who changes utils/price.ts finds everything about it in price.test.ts.
 */
export function checkSplitTests(root: string, files: readonly string[]): Finding[] {
	const tests = files.filter(isTestFile).flatMap(file => testOf(root, file, files))
	return [...Map.groupBy(tests, ({ kind, source, setting }) => `${source} ${kind} ${setting}`).values()].flatMap(
		same => {
			const [first, ...others] = same
			const lines = same.reduce((sum, test) => sum + test.lines, 0)
			return first === undefined || others.length === 0 || lines > MOST_LINES ? [] : [split(first, others)]
		},
	)
}

function testOf(root: string, file: string, files: readonly string[]): Test[] {
	const { topic, kind } = TEST.exec(path.posix.basename(file))?.groups ?? {}
	if (topic === undefined || kind === undefined || path.posix.basename(path.posix.dirname(file)) !== '__tests__') {
		return []
	}
	const source = sourceOf(root, file, topic, files)
	if (source === null) {
		return []
	}
	const parsed = parseFile(root, file)
	const lines = parsed.source.trimEnd().split('\n').length
	return [{ file, kind, source, lines, setting: settingOf(parsed) }]
}

const ENVIRONMENT = /@(?:vitest|jest)-environment(?:-options)?\s.*/
const FOR_WHOLE_FILE: ReadonlySet<string> = new Set(['mock', 'unmock'])

/** vi.mock() replaces a module for the whole file, wherever it is written, and a comment picks the environment. */
function settingOf({ program, source, comments }: ParsedFile): string {
	const found = comments.flatMap(({ text }) => ENVIRONMENT.exec(text)?.[0].trim() ?? [])
	walk(program, node => {
		if (
			node.type === 'CallExpression' &&
			node.callee.type === 'MemberExpression' &&
			node.callee.object.type === 'Identifier' &&
			node.callee.object.name === 'vi' &&
			node.callee.property.type === 'Identifier' &&
			FOR_WHOLE_FILE.has(node.callee.property.name)
		) {
			found.push(source.slice(node.start, node.end))
		}
	})
	return found.sort().join('\n')
}

/**
 * The file a test is about: the one it is named after, or else the only one it uses of the folder it is for. A test that
 * goes through HTTP or the screen uses none, and one that uses several is about how they work together. A test named
 * after a file somewhere else, or one that only uses a file deeper down, is about more than that file.
 */
function sourceOf(root: string, file: string, topic: string, files: readonly string[]): string | null {
	const folder = path.posix.dirname(path.posix.dirname(file))
	const isDirect = (one: string) => path.posix.dirname(one) === folder
	const named = files.filter(one => !isTestFile(one) && path.posix.parse(one).name === topic)
	if (named.length > 0) {
		return named.find(isDirect) ?? null
	}
	const used = parseFile(root, file)
		.imports.filter(({ kind, specifier }) => kind === 'value' && specifier.startsWith('.'))
		.map(({ specifier }) => path.posix.join(path.posix.dirname(file), specifier))
		.filter(one => one.startsWith(`${folder}/`) && !isTestFile(one) && !isShared(one.slice(folder.length)))
	const [source, ...others] = new Set(used)
	return source !== undefined && others.length === 0 && isDirect(source) ? source : null
}

/** An index.ts and constants name many topics, so using them says nothing about the one that a test is for. */
function isShared(inside: string): boolean {
	return /\/(constants|index\.tsx?$)/.test(inside) || inside.endsWith(`/${CONSTANTS_FILE}`)
}

function split({ file, kind, source }: Test, others: readonly Test[]): Finding {
	const names = others.map(other => path.posix.basename(other.file))
	return {
		rule: 'structure/split-tests',
		file,
		line: 1,
		message: `This and ${names.join(', ')} ${names.length === 1 ? 'both' : 'all'} test ${source}, and fit in one file.`,
		fix: `Merge them into ${path.posix.dirname(file)}/${path.posix.parse(source).name}${kind}.`,
	}
}
