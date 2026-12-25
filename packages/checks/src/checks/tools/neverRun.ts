import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { parseFile, walk } from '../../lib/ast.ts'
import { parseJsonc } from '../../lib/parseJson.ts'
import { isForTests, isToolSetting } from '../../lib/project.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

import { listMutants } from './mutationReport.ts'
import { UNTESTED_FIX } from './parsers.ts'
import type { Mutant, MutationReport } from './mutationReport.ts'

const fallowSchema = z.object({
	overrides: z.array(
		z.object({ files: z.array(z.string()).default([]), rules: z.record(z.string(), z.string()).default({}) }),
	),
})

/**
 * Changed code in a function of which no test runs any changed line. fallow leaves it out of the score, which is about what
 * the tests do run, so a new function without a test would pass beside a tested one. A function that a test runs in part is
 * left to the score.
 */
export function neverRun(root: string, { mutants }: MutationReport, unnoticed: readonly Mutant[]): Mutant[] {
	const run = new Set(mutants.filter(({ status }) => !NOT_RUN.has(status)).map(functionOf))
	const missed = unnoticed.filter(mutant => mutant.status === 'no_coverage' && !run.has(functionOf(mutant)))
	return [...Map.groupBy(missed, ({ file }) => file)].flatMap(([file, found]) => {
		const stubs = stubsIn(parseFile(root, file))
		return found.filter(({ span }) => !stubs.some(([start, end]) => start <= span[0] && span[1] <= end))
	})
}

/**
 * Without the code that no test runs and that needs none: helpers of tests, settings of tools, and what .fallowrc.json leaves
 * out. Where a test does run such code, it stays, because it counts in fallow's score.
 */
export function withoutUntestable(root: string, unnoticed: readonly Mutant[]): Mutant[] {
	const excused = withoutTests(root)
	const needsNone = (file: string) =>
		isForTests(file) || isToolSetting(file) || excused.some(glob => path.matchesGlob(file, glob))
	return unnoticed.filter(({ file, status }) => status !== 'no_coverage' || !needsNone(file))
}

export function describeNeverRun(root: string, missed: readonly Mutant[]): Finding {
	return {
		rule: 'mutation/never-run',
		file: '.',
		line: 1,
		message: ['No test runs this changed code:', ...listMutants(root, missed)].join('\n'),
		fix: UNTESTED_FIX,
	}
}

/** Every other status means that a test runs the code. fallow prunes what it never tries, such as dead code. */
const NOT_RUN = new Set(['no_coverage', 'pruned'])

/** Two functions can have the same name, so by its place. Code outside every function counts as one for each file. */
function functionOf({ file, function_span: span }: Mutant): string {
	return `${file}:${span?.join('-') ?? ''}`
}

/**
 * Where the functions are that do nothing but fail, in bytes. They are there not to run: notReachable() itself, or what
 * stands in for a function until the app passes in the real one.
 */
function stubsIn({ program, source }: ParsedFile): (readonly [number, number])[] {
	const bytes = (offset: number) => Buffer.byteLength(source.slice(0, offset))
	const stubs: (readonly [number, number])[] = []
	walk(program, node => {
		const isFunction =
			node.type === 'ArrowFunctionExpression' ||
			node.type === 'FunctionExpression' ||
			node.type === 'FunctionDeclaration'
		if (isFunction && node.body !== null && onlyFails(node.body, source)) {
			stubs.push([bytes(node.start), bytes(node.end)])
		}
	})
	return stubs
}

/** throw new Error('…'), or Promise.reject(new Error('…')), and nothing before it. */
function onlyFails(body: Node, source: string): boolean {
	if (body.type === 'BlockStatement') {
		const [first] = body.body
		return first !== undefined && onlyFails(first, source)
	}
	if (body.type === 'ReturnStatement') {
		return body.argument !== null && onlyFails(body.argument, source)
	}
	const isReject =
		body.type === 'CallExpression' && source.slice(body.callee.start, body.callee.end) === 'Promise.reject'
	return isReject || body.type === 'ThrowStatement'
}

/** Files that need no test, such as the one that starts the server: .fallowrc.json turns their coverage gaps off. */
function withoutTests(root: string): readonly string[] {
	const file = path.join(root, '.fallowrc.json')
	const config = fallowSchema.safeParse(existsSync(file) ? parseJsonc(readFileSync(file, 'utf8')) : null)
	return (config.data?.overrides ?? [])
		.filter(({ rules }) => rules['coverage-gaps'] === 'off')
		.flatMap(({ files }) => files)
}
