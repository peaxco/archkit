import { readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { skipped, toResult } from '../../lib/findings.ts'
import { findBase } from '../../lib/git.ts'
import { parseJson } from '../../lib/parseJson.ts'
import { run } from '../../lib/run.ts'
import { MUTATION } from '../tools/catalog.ts'
import type { CheckResult } from '../../lib/findings.ts'

const reportSchema = z.object({
	mutants: z.array(
		z.object({
			file: z.string(),
			line: z.number(),
			status: z.string(),
			span: z.tuple([z.number(), z.number()]),
			change: z.object({ to: z.string() }),
			covering_tests: z.array(z.string()).default([]),
		}),
	),
})

const CHECK = 'survivors'

/** Small changes to the code that no test noticed. */
export function survivorFacts(root: string): CheckResult {
	const base = findBase(root)
	if (base.status === 'none') {
		return notMeasured(base.reason)
	}
	const result = run(root, 'fallow', [...MUTATION, '--format', 'json', '--base', base.commit])
	if (result.status === 'missing') {
		return notMeasured('fallow is not installed')
	}
	const report = reportSchema.safeParse(parseJson(reportIn(result.stdout)))
	if (!report.success) {
		return notMeasured(`fallow gave no report: ${result.output.slice(-300)}`)
	}
	const findings = report.data.mutants.flatMap(mutant => {
		if (mutant.status !== 'survived' && mutant.status !== 'no_coverage') {
			return []
		}
		const before = Buffer.from(readFileSync(path.join(root, mutant.file)))
			.subarray(...mutant.span)
			.toString()
		// By design nothing reaches these.
		if (before.startsWith('notReachable(')) {
			return []
		}
		const isRun = mutant.status === 'survived'
		return [
			{
				rule: isRun ? 'tests/unnoticed-change' : 'tests/never-run',
				file: mutant.file,
				line: mutant.line,
				message: `\`${shorten(before)}\` → \`${shorten(mutant.change.to)}\`: ${
					isRun
						? `no test noticed. It is run by ${mutant.covering_tests.slice(0, 2).join(' and ')}`
						: 'no test runs this'
				}.`,
				fix: 'If this decision matters, add a check that depends on it.',
			},
		]
	})
	return toResult(CHECK, findings)
}

function notMeasured(reason: string): CheckResult {
	return skipped(CHECK, 'toolMissing', reason)
}

/** Progress lines may surround the report. */
function reportIn(output: string): string {
	return output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1)
}

function shorten(code: string): string {
	const line = code.replaceAll(/\s+/g, ' ')
	return line.length > 60 ? `${line.slice(0, 57)}...` : line
}
