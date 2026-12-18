import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { z } from 'zod'

import { PACKAGE_ROOT } from '../../lib/ownFiles.ts'
import { parseJson } from '../../lib/parseJson.ts'
import { DEFAULT_TIMEOUT_MS, run } from '../../lib/run.ts'
import type { Project } from '../../lib/project.ts'
import type { RunResult } from '../../lib/run.ts'

const mutantSchema = z.object({
	file: z.string(),
	line: z.number(),
	status: z.string(),
	/** In bytes, from the top of the file. */
	span: z.tuple([z.number(), z.number()]),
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
const OFFLINE = pathToFileURL(path.join(PACKAGE_ROOT, 'configs/offline.mjs')).href

/** Breaks the changed code in small ways and runs the tests that reach it. */
export function runMutation({ root, config }: Project, base: string): MutationRun {
	const isBackend = config.kind === 'backend'
	// fallow leaves out code that reaches a database, and with it every permission check of an action. In a backend's
	// tests the database is in memory, and offline.mjs keeps the rest of the world out of reach.
	const args = [...MUTATION, ...(isBackend ? ['--allow-side-effects'] : []), '--base', base]
	const options = [process.env['NODE_OPTIONS'], `--import=${OFFLINE}`].filter(Boolean).join(' ')
	const env = isBackend ? { NODE_OPTIONS: options } : {}
	const result = run(root, 'fallow', [...args, '--format', 'json'], env, DEFAULT_TIMEOUT_MS)
	const report = reportSchema.safeParse(result.status === 'finished' ? parseJson(reportIn(result.stdout)) : null)
	return { result, report: report.data ?? null }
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
