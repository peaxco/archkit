import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { z } from 'zod'
import type { CoverageProvider, Vitest } from 'vitest/node'

/** Inside the folder of a run: V8's coverage for fallow, and the names of the files that the tests loaded. */
export const V8_FOLDER = 'v8'
export const LOADED = 'loaded.json'

/** What coverageProvider's takeCoverage returns in a worker. */
const ranSchema = z.array(
	z.object({
		file: z.string(),
		before: z.number(),
		functions: z.array(
			// V8 says more about a function, which fallow reads and this file doesn't.
			z.looseObject({
				ranges: z.array(z.object({ startOffset: z.number(), endOffset: z.number(), count: z.number() })),
			}),
		),
	}),
)
type Ran = z.infer<typeof ranSchema>[number]

/** One project of vitest in one environment, such as node or jsdom. Vite compiles a file for each of them apart. */
type Place = { readonly projectName: string; readonly environment: string; readonly ran: Ran[] }

/** Collects what the workers measured, and writes it once all tests are done. */
export function coverageReport(): CoverageProvider {
	const places = new Map<string, Place>()
	let vitest: Vitest | null = null
	const started = () => {
		if (vitest === null) {
			throw new Error('vitest did not start the coverage provider')
		}
		return vitest
	}
	return {
		name: 'archkit',
		initialize(context) {
			vitest = context
		},
		resolveOptions: () => started().config.coverage,
		clean: () => places.clear(),
		onAfterSuiteRun({ coverage, projectName = '', environment }) {
			const key = JSON.stringify([projectName, environment])
			const place = places.get(key) ?? { projectName, environment, ran: [] }
			place.ran.push(...ranSchema.parse(coverage))
			places.set(key, place)
		},
		async generateCoverage() {
			const { config, projects } = started()
			const folder = path.join(config.coverage.reportsDirectory, V8_FOLDER)
			mkdirSync(folder, { recursive: true })
			const pending = [...places.values()].map(({ projectName, environment, ran }) => {
				const server = projects.find(({ name }) => name === projectName)?.vite
				return toV8(ran, async file => server?.environments[environment]?.transformRequest(file))
			})
			const reports = await Promise.all(pending)
			for (const [index, report] of reports.entries()) {
				writeFileSync(path.join(folder, `coverage-${index}.json`), JSON.stringify(report))
			}
			const loaded = new Set([...places.values()].flatMap(({ ran }) => ran.map(({ file }) => file)))
			writeFileSync(path.join(config.coverage.reportsDirectory, LOADED), JSON.stringify([...loaded]))
		},
		reportCoverage() {},
	}
}

type Compiled = { readonly code: string; readonly map: object | null }

/**
 * The form that NODE_V8_COVERAGE has, with the source maps that Node leaves out for code that Vite compiled. fallow needs
 * them to tell which lines of the file ran, and finds the file by the full path in the map's sources.
 */
async function toV8(ran: readonly Ran[], compile: (file: string) => Promise<Compiled | null | undefined>) {
	const files = await Promise.all(
		[...Map.groupBy(ran, one => one.file)].map(async ([file, runs]) => {
			const compiled = await compile(file)
			if (compiled?.map == null) {
				return []
			}
			const { code, map } = compiled
			const url = pathToFileURL(file).href
			const lineLengths = code.split('\n').map(line => line.length)
			return [
				{
					sourceMap: [url, { lineLengths, data: { ...map, sources: [file] }, url: null }] as const,
					scripts: runs.map(one => ({
						scriptId: '0',
						url,
						functions: withoutWrapper(one, code.length),
					})),
				},
			]
		}),
	)
	return {
		result: files.flat().flatMap(({ scripts }) => scripts),
		'source-map-cache': Object.fromEntries(files.flat().map(({ sourceMap }) => sourceMap)),
	}
}

/** vitest runs a file inside a function of its own, which is not in the source map. */
function withoutWrapper({ functions, before }: Ran, length: number): Ran['functions'] {
	const at = (offset: number) => Math.min(Math.max(offset - before, 0), length)
	return functions.map(({ ranges, ...rest }) => ({
		...rest,
		ranges: ranges.map(({ startOffset, endOffset, count }) => ({
			startOffset: at(startOffset),
			endOffset: at(endOffset),
			count,
		})),
	}))
}
