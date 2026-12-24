import { z } from 'zod'

import { parseJson } from './parseJson.ts'
import { run } from './run.ts'
import { keepUntilShared } from './sharedWork.ts'

const entriesSchema = z.object({ entry_points: z.array(z.object({ path: z.string(), source: z.string() })) })

/** Lists asked for during sharedWork, by folder. */
const known = new Map<string, ReadonlySet<string> | null>()

/**
 * The files that package.json makes public. fallow knows them also when "exports" names what a build writes to dist/. When
 * the build gives a file another name, "entry" in .fallowrc.json names it. Null when fallow can't say, such as when it isn't
 * installed: its own check reports that.
 */
export function publicFiles(root: string): ReadonlySet<string> | null {
	const found = known.get(root)
	if (found !== undefined) {
		return found
	}
	const result = run(root, 'fallow', ['list', '--entry-points', '--format', 'json', '--quiet'])
	const parsed = entriesSchema.safeParse(result.status === 'finished' ? parseJson(result.stdout) : null)
	const files = parsed.success
		? new Set(
				parsed.data.entry_points
					.filter(({ source }) => source.startsWith('package.json') || source === 'manual entry')
					.map(one => one.path),
			)
		: null
	if (known.size > 0 || keepUntilShared(() => known.clear())) {
		known.set(root, files)
	}
	return files
}
