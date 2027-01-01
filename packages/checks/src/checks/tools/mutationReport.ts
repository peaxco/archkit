import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { z } from 'zod'

import { hasServer } from '../../lib/config.ts'
import { PACKAGE_ROOT } from '../../lib/ownFiles.ts'
import { parseJson } from '../../lib/parseJson.ts'
import { projectDiff } from '../../lib/projectDiff.ts'
import { DEFAULT_TIMEOUT_MS, run } from '../../lib/run.ts'
import type { Project } from '../../lib/project.ts'
import type { RunResult } from '../../lib/run.ts'

const mutantSchema = z.object({
	file: z.string(),
	line: z.number(),
	status: z.string(),
	/** In bytes, from the top of the file. */
	span: z.tuple([z.number(), z.number()]),
	/** Of the function around it, in bytes. None outside every function. */
	function_span: z.tuple([z.number(), z.number()]).nullish(),
	change: z.object({ to: z.string() }),
	covering_tests: z.array(z.string()).default([]),
})

const reportSchema = z.object({
	mutants: z.array(mutantSchema),
	/** Tests that failed before anything was changed. fallow goes on without them. */
	baseline_failures: z.array(z.object({ file: z.string(), test_id: z.string(), message: z.string() })).default([]),
	errors: z.array(z.object({ message: z.string() })).default([]),
	gate_outcomes: z.object({
		'mutation-min-score': z.object({
			status: z.string(),
			observed: z.number().optional(),
			threshold: z.number(),
		}),
	}),
})

export type Mutant = z.infer<typeof mutantSchema>
export type MutationReport = z.infer<typeof reportSchema>

type MutationRun = {
	readonly result: RunResult
	/** Null when fallow gave none. */
	readonly report: MutationReport | null
}

/** fallow 3.57 can't read back its own mutation cache: every second run would fail. */
const MUTATION = ['mutation', '--allow-dirty', '--no-cache', '--time-budget', '10m', '--quiet'] as const
/**
 * fallow alone starts one for every two cores, and counts 1 GB for each. One whose tests open databases in memory can take
 * 7 GB: on 24 cores, twelve filled 48 GB, and the system stopped them halfway.
 */
const MOST_RUNNERS = 4
const preload = (file: string) => `--import=${pathToFileURL(path.join(PACKAGE_ROOT, 'configs', file)).href}`

/** Breaks the changed code in small ways and runs the tests that reach it. */
export function runMutation({ root, config }: Project, base: string): MutationRun {
	const folder = mkdtempSync(path.join(tmpdir(), 'archkit-mutation-'))
	try {
		return runOn({ root, config }, changedSince(root, base, path.join(folder, 'changes.diff')))
	} finally {
		rmSync(folder, { recursive: true, force: true })
	}
}

/**
 * Which code fallow has to break. Left to compare by itself, it takes a file for new that came from another package or that
 * git doesn't know yet, and gives up when only a package.json changed that the top of the monorepo has too.
 */
function changedSince(root: string, base: string, file: string): readonly string[] {
	const diff = projectDiff(root, base)
	if (diff === null) {
		return ['--base', base]
	}
	writeFileSync(file, diff)
	return ['--diff-file', file]
}

function runOn({ root, config }: Pick<Project, 'root' | 'config'>, scope: readonly string[]): MutationRun {
	const isServer = hasServer(config.kind)
	// fallow leaves out code that reaches a database, and with it every permission check of an action. In a backend's
	// tests the database is in memory, and offline.mjs keeps the rest of the world out of reach.
	const args = [...MUTATION, ...fewerRunners(), ...(isServer ? ['--allow-side-effects'] : []), ...scope]
	const preloads = [preload('propertySeed.mjs'), ...(isServer ? [preload('offline.mjs')] : [])]
	const options = [process.env['NODE_OPTIONS'], ...preloads].filter(Boolean).join(' ')
	const result = run(root, 'fallow', [...args, '--format', 'json'], { NODE_OPTIONS: options }, DEFAULT_TIMEOUT_MS)
	const report = reportSchema.safeParse(result.status === 'finished' ? parseJson(reportIn(result.stdout)) : null)
	return { result, report: report.data ?? null }
}

/** On fewer cores fallow starts no more than this by itself, and there the flag could only raise it. */
function fewerRunners(): readonly string[] {
	return availableParallelism() > MOST_RUNNERS ? ['--concurrency', String(MOST_RUNNERS)] : []
}

/** Progress lines may surround the report. */
function reportIn(output: string): string {
	return output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1)
}

/** Changes that broke the code without any test failing. By design nothing reaches notReachable(). */
export function survivors(root: string, { mutants }: MutationReport): Mutant[] {
	return mutants.filter(
		mutant =>
			(mutant.status === 'survived' || mutant.status === 'no_coverage') &&
			!codeBefore(root, mutant).startsWith('notReachable('),
	)
}

const MOST_LISTED = 20

/** One line for each, with its place, and how many more there are. */
export function listMutants(root: string, mutants: readonly Mutant[]): string[] {
	const listed = mutants
		.slice(0, MOST_LISTED)
		.map(mutant => `${mutant.file}:${mutant.line}  ${describeMutant(root, mutant)}`)
	const others = mutants.length - listed.length
	return [...listed, ...(others > 0 ? [`and ${others} more`] : [])]
}

export function describeMutant(root: string, mutant: Mutant): string {
	const change = `\`${shorten(codeBefore(root, mutant))}\` → \`${shorten(mutant.change.to)}\``
	return mutant.status === 'survived'
		? `${change}: no test noticed. It is run by ${mutant.covering_tests.slice(0, 2).join(' and ')}.`
		: `${change}: no test runs this.`
}

function codeBefore(root: string, { file, span }: Mutant): string {
	return readFileSync(path.join(root, file))
		.subarray(...span)
		.toString()
}

function shorten(code: string): string {
	const line = code.replaceAll(/\s+/g, ' ')
	return line.length > 60 ? `${line.slice(0, 57)}...` : line
}
