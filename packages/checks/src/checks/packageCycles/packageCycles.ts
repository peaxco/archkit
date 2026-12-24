import { readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { skipped, toResult } from '../../lib/findings.ts'
import { lineIndex } from '../../lib/lines.ts'
import { parseJson } from '../../lib/parseJson.ts'
import { workspaceFolders } from '../../lib/workspace.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

/** A list that isn't one names no package. The rest of its file still counts. */
const names = z.record(z.string(), z.unknown()).catch({})
const manifestSchema = z.looseObject({
	name: z.string(),
	dependencies: names,
	devDependencies: names,
	optionalDependencies: names,
	peerDependencies: names,
})

type Package = {
	readonly name: string
	readonly file: string
	readonly source: string
	/** The packages of this monorepo that it names. */
	readonly uses: readonly string[]
}

/**
 * Packages that need each other. fallow reports cycles between files, but it runs inside one package at a time, so it never
 * sees one that goes through two. What a package imports and doesn't name in package.json, fallow reports.
 */
export function packageCycles(project: Project): CheckResult {
	if (project.config.kind !== 'monorepo') {
		return skipped('packageCycles', 'notApplicable', 'Only for a monorepo')
	}
	const packages = readPackages(project.root)
	return toResult(
		'packageCycles',
		findCycles(packages).flatMap(cycle => describeCycle(cycle, packages)),
	)
}

/** Also those with another stack: a cycle through one of them is still a cycle. */
function readPackages(root: string): ReadonlyMap<string, Package> {
	const read = workspaceFolders(root).flatMap(folder => {
		const file = path.posix.join(folder, 'package.json')
		const source = readFileSync(path.join(root, file), 'utf8')
		const manifest = manifestSchema.safeParse(parseJson(source))
		return manifest.success ? [{ file, source, manifest: manifest.data }] : []
	})
	const own = new Set(read.map(({ manifest }) => manifest.name))
	return new Map(
		read.map(({ file, source, manifest }) => {
			const { name, dependencies, devDependencies, optionalDependencies, peerDependencies } = manifest
			const uses = [dependencies, devDependencies, optionalDependencies, peerDependencies]
				.flatMap(Object.entries)
				.filter(([one, range]) => own.has(one) && !isPublished(range))
			return [name, { name, file, source, uses: uses.map(([one]) => one) }]
		}),
	)
}

/** Yarn takes "npm:1.0.0" from the registry, also when a workspace has that name. That copy is built already. */
function isPublished(range: unknown): boolean {
	return typeof range === 'string' && range.startsWith('npm:')
}

/** One cycle for each package that no cycle found before goes through, as short as there is. */
function findCycles(packages: ReadonlyMap<string, Package>): string[][] {
	const reported = new Set<string>()
	const cycles: string[][] = []
	for (const start of [...packages.keys()].sort()) {
		const cycle = reported.has(start) ? null : shortestWayBack(start, packages)
		if (cycle !== null) {
			cycles.push(cycle)
			for (const name of cycle) {
				reported.add(name)
			}
		}
	}
	return cycles
}

/** The packages on the way from start to itself, or null when there is none. */
function shortestWayBack(start: string, packages: ReadonlyMap<string, Package>): string[] | null {
	const seen = new Set<string>()
	const ways = [[start]]
	for (let way = ways.shift(); way !== undefined; way = ways.shift()) {
		const uses = packages.get(way.at(-1) ?? '')?.uses ?? []
		if (uses.includes(start)) {
			return way
		}
		const next = uses.filter(name => !seen.has(name))
		for (const name of next) {
			seen.add(name)
			ways.push([...way, name])
		}
	}
	return null
}

function describeCycle(cycle: readonly string[], packages: ReadonlyMap<string, Package>): Finding[] {
	const [first = '', second = first] = cycle
	const from = packages.get(first)
	if (from === undefined) {
		return []
	}
	const { file, source } = from
	// The name also stands in the package's own "name" when it needs itself, and then the last one is the dependency.
	const at = source.lastIndexOf(`"${second}"`)
	return [
		{
			rule: 'packageCycles/cycle',
			file,
			line: lineIndex(source)(Math.max(at, 0)),
			message: `These packages need each other: ${[...cycle, first].join(' → ')}.`,
			fix: 'Move what both need into a package of its own, or pass it in as an argument. A dev dependency counts too: no order of building them is right.',
		},
	]
}
