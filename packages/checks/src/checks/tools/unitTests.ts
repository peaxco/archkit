import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { run } from '../../lib/run.ts'
import type { RunResult } from '../../lib/run.ts'

export type UnitRun = { readonly result: RunResult; readonly coverage: string }

/**
 * The unit tests run once in a verify: the tests check reads how they went, and the coverage check what they ran. Node
 * writes its coverage to a fresh folder each time, as it adds files to one: an old run's would count as this one's.
 */
const runs = new Map<string, UnitRun>()

export function runUnitTests(root: string, args: readonly string[], timeoutMs?: number): RunResult {
	forget(root)
	const coverage = mkdtempSync(path.join(tmpdir(), 'archkit-coverage-'))
	const result = run(root, 'vitest', args, { NODE_V8_COVERAGE: coverage }, timeoutMs)
	runs.set(root, { result, coverage })
	return result
}

/** The last run of the project's unit tests, if the tests check ran them. Read once: its coverage is removed after. */
export function withUnitRun<T>(root: string, use: (unit: UnitRun | undefined) => T): T {
	try {
		return use(runs.get(root))
	} finally {
		forget(root)
	}
}

function forget(root: string): void {
	const old = runs.get(root)
	if (old !== undefined) {
		rmSync(old.coverage, { recursive: true, force: true })
		runs.delete(root)
	}
}
