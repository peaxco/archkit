import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { run } from '../../lib/run.ts'
import type { RunResult } from '../../lib/run.ts'

export type UnitRun = { readonly result: RunResult; readonly coverage: string }

/** TypeScript in a checkout of archkit, JavaScript once it is built. */
const PROVIDER = `coverageProvider${path.extname(import.meta.filename)}`

/**
 * vitest gives the path of a provider to Vite, which can't find a file outside the project when the tests run in jsdom. Node
 * loads a data: module itself, so this one finds the provider wherever archkit is installed.
 */
const providerModule = () => {
	const url = pathToFileURL(path.join(import.meta.dirname, PROVIDER)).href
	return `data:text/javascript,${encodeURIComponent(`export { default } from ${JSON.stringify(url)}`)}`
}

/**
 * The unit tests run once in a verify: the tests check reads how they went, and the coverage check what they ran. That goes
 * to a fresh folder each time: an old run's would count as this one's.
 */
const runs = new Map<string, UnitRun>()

export function runUnitTests(root: string, args: readonly string[], timeoutMs?: number): RunResult {
	forget(root)
	const coverage = mkdtempSync(path.join(tmpdir(), 'archkit-coverage-'))
	const measured = [
		'--coverage.enabled',
		'--coverage.provider=custom',
		`--coverage.customProviderModule=${providerModule()}`,
		`--coverage.reportsDirectory=${coverage}`,
	]
	const result = run(root, 'vitest', [...args, ...measured], {}, timeoutMs)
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
