import { z } from 'zod'

import { isForTests } from '../../lib/project.ts'
import type { Finding } from '../../lib/findings.ts'

/** Which files of the project a file imports. */
export type Imports = ReadonlyMap<string, readonly string[]>

const fallowSchema = z.object({ entry: z.array(z.string()) })

/**
 * Code that no code needs: only tests lead to it. fallow takes such a file for a helper of the tests and says nothing. It
 * reports the single exports, when the rest of their file is used.
 */
export function checkTestOnlyFiles(imports: Imports, entries: readonly string[]): Finding[] {
	const imported = new Set([...imports.values()].flat())
	const files = [...imports.keys()]
	// A file nobody imports is started from outside, or fallow reports it as unused.
	const starts = files.filter(file => !isForTests(file) && (!imported.has(file) || entries.includes(file)))
	const used = reachable(imports, starts)
	const tested = reachable(imports, files.filter(isForTests))
	return files
		.filter(file => file.startsWith('src/') && !isForTests(file) && tested.has(file) && !used.has(file))
		.map(file => ({
			rule: 'layers/only-tests-use-it',
			file,
			line: 1,
			message: 'Only tests lead to this file, so no code needs it.',
			fix: 'Delete it together with its tests, or use it. A helper for tests goes in src/testing or __tests__/support.',
		}))
}

/** The programs that .fallowrc.json names, such as a worker: something outside starts them, whoever tests them. */
export function entriesOf(fallowConfig: unknown): readonly string[] {
	const config = fallowSchema.safeParse(fallowConfig)
	return config.success ? config.data.entry : []
}

/** The files that these lead to, and they themselves. */
export function reachable(imports: Imports, starts: readonly string[]): ReadonlySet<string> {
	const found = new Set<string>()
	const waiting = [...starts]
	for (let file = waiting.pop(); file !== undefined; file = waiting.pop()) {
		if (!found.has(file)) {
			found.add(file)
			waiting.push(...(imports.get(file) ?? []))
		}
	}
	return found
}
