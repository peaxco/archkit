import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { parseJsonc } from '../../lib/parseJson.ts'
import { isForTests } from '../../lib/project.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { listMutants } from './mutationReport.ts'
import { UNTESTED_FIX } from './parsers.ts'
import type { Mutant, MutationReport } from './mutationReport.ts'

const fallowSchema = z.object({
	overrides: z.array(
		z.object({ files: z.array(z.string()).default([]), rules: z.record(z.string(), z.string()).default({}) }),
	),
})

/**
 * Changed code of which no test runs a line. fallow's score is about the code that tests do run, so without any it has
 * none, and its gate is skipped as if there were nothing to measure.
 */
export function neverRun(project: Project, { summary }: MutationReport, unnoticed: readonly Mutant[]): Finding[] {
	if (summary.coverage !== 0) {
		return []
	}
	const excused = withoutTests(project.root)
	const missed = unnoticed.filter(
		({ file }) => !isForTests(file) && !excused.some(glob => path.matchesGlob(file, glob)),
	)
	if (missed.length === 0) {
		return []
	}
	return [
		{
			rule: 'mutation/never-run',
			file: '.',
			line: 1,
			message: ['No test runs any of the changed code:', ...listMutants(project.root, missed)].join('\n'),
			fix: UNTESTED_FIX,
		},
	]
}

/** Files that need no test, such as the one that starts the server: .fallowrc.json turns their coverage gaps off. */
function withoutTests(root: string): readonly string[] {
	const file = path.join(root, '.fallowrc.json')
	const config = fallowSchema.safeParse(existsSync(file) ? parseJsonc(readFileSync(file, 'utf8')) : null)
	return (config.data?.overrides ?? [])
		.filter(({ rules }) => rules['coverage-gaps'] === 'off')
		.flatMap(({ files }) => files)
}
