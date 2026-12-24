import { Session } from 'node:inspector'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Profiler } from 'node:inspector'

import type { CoverageProviderModule } from 'vitest/node'

const TYPESCRIPT = /\.[cm]?tsx?$/

/** One for the whole worker, which can run several test files. */
let counting: Session | null = null

/**
 * Measures what the unit tests run, for the coverage check. vitest loads it as its coverage provider, in every worker.
 *
 * NODE_V8_COVERAGE can't do it. Node writes that when a process ends by itself, and vitest stops its workers with a
 * signal. It also has no source maps for code that Vite compiled, so fallow can't tell which lines of the file ran.
 */
const provider: CoverageProviderModule = {
	/** Only the main process asks for this. It is imported here to keep it out of the workers. */
	getProvider: async () => (await import('./coverageReport.ts')).coverageReport(),
	startCoverage() {
		if (counting !== null) {
			return
		}
		const session = new Session()
		session.connect()
		session.post('Profiler.enable')
		session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true })
		counting = session
	},
	/** For each file: the characters that vitest puts before its code, and what V8 counted in it. */
	takeCoverage(options) {
		return takeScripts().flatMap(({ url, functions }) => {
			const file = ownFile(url)
			// Without this, what follows is no code that vitest had Vite compile.
			const started = options?.moduleExecutionInfo?.get(file ?? '')
			return file === null || started === undefined ? [] : [{ file, before: started.startOffset, functions }]
		})
	},
}

// biome-ignore lint/style/noDefaultExport: vitest takes the provider from the default export.
export default provider

/** As Vite and vitest name a file, also on Windows. */
const withSlashes = (file: string) => file.replaceAll(path.sep, '/')

/** The session answers at once. Each answer counts from the one before it, so a shared worker counts nothing twice. */
function takeScripts(): Profiler.ScriptCoverage[] {
	const scripts: Profiler.ScriptCoverage[] = []
	counting?.post('Profiler.takePreciseCoverage', (error, taken) => {
		if (error === null) {
			scripts.push(...taken.result)
		}
	})
	return scripts
}

/** The path of a TypeScript file of this project, or null for a package, for Node itself and for another workspace. */
function ownFile(url: string): string | null {
	if (!url.startsWith('file://') || !TYPESCRIPT.test(url) || url.includes('/node_modules/')) {
		return null
	}
	const file = fileURLToPath(url)
	return file.startsWith(`${process.cwd()}${path.sep}`) ? withSlashes(file) : null
}
