import { z } from 'zod'

import { parseJson } from './parseJson.ts'
import { isForTests } from './project.ts'
import { run } from './run.ts'
import { keepUntilShared } from './sharedWork.ts'

const SCRIPT = 'package.json script'

const entrySchema = z.object({ path: z.string(), source: z.string() })
type Entry = z.infer<typeof entrySchema>
const entriesSchema = z.object({ entry_points: z.array(entrySchema) })

/** Where fallow starts reading a library. */
type EntryPoints = {
	/** What others may use. */
	readonly published: ReadonlySet<string>
	/** Programs that a script of the library runs. They are in use, but no way in for others. */
	readonly scripts: ReadonlySet<string>
}

/** Lists asked for during sharedWork, by folder. */
const known = new Map<string, EntryPoints | null>()

/**
 * The files that package.json makes public. fallow knows them also when "exports" names what a build writes to dist/. When
 * the build gives a file another name, "entry" in .fallowrc.json names it. Null when fallow can't say, such as when it isn't
 * installed: its own check reports that.
 */
export function publicFiles(root: string): ReadonlySet<string> | null {
	return entryPoints(root)?.published ?? null
}

/** The public files, and the programs that scripts run. Null as for publicFiles. */
export function entryPoints(root: string): EntryPoints | null {
	const found = known.get(root)
	if (found !== undefined) {
		return found
	}
	const result = run(root, 'fallow', ['list', '--entry-points', '--format', 'json', '--quiet'])
	const parsed = entriesSchema.safeParse(result.status === 'finished' ? parseJson(result.stdout) : null)
	const pathsOf = (entries: readonly Entry[]) => new Set(entries.map(entry => entry.path))
	const files = parsed.success
		? {
				published: pathsOf(parsed.data.entry_points.filter(isPublic)),
				scripts: pathsOf(parsed.data.entry_points.filter(({ source }) => source === SCRIPT)),
			}
		: null
	if (known.size > 0 || keepUntilShared(() => known.clear())) {
		known.set(root, files)
	}
	return files
}

/** A test can be in "entry" too, for a tool that fallow doesn't know to run it. */
function isPublic({ path, source }: Entry): boolean {
	return !isForTests(path) && (source === 'manual entry' || (source.startsWith('package.json') && source !== SCRIPT))
}
