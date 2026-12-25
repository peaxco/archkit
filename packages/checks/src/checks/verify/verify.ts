import path from 'node:path'

import { ConfigError } from '../../lib/config.ts'
import { crashed } from '../../lib/findings.ts'
import { loadProject } from '../../lib/project.ts'
import { sharedWork } from '../../lib/sharedWork.ts'
import { checkedWorkspaces } from '../../lib/workspace.ts'
import { generated } from '../generated/generated.ts'
import { layers } from '../layers/layers.ts'
import { packageCycles } from '../packageCycles/packageCycles.ts'
import { packageRules } from '../packageRules/packageRules.ts'
import { setup } from '../setup/setup.ts'
import { structure } from '../structure/structure.ts'
import { TOOLS } from '../tools/catalog.ts'
import { coverage } from '../tools/coverage.ts'
import { mutation } from '../tools/mutation.ts'
import { appliesTo, runTool } from '../tools/runTool.ts'
import { unsafeMigrations } from '../tools/squawk.ts'
import type { CheckResult } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

type Stage = 'fast' | 'full'

/** A result with how long its check took. */
type TimedResult = CheckResult & { readonly durationMs: number }

type ProjectReport = { readonly project: string; readonly results: readonly TimedResult[] }

type VerifyOptions = {
	readonly stage: Stage
	/** Only these checks, from either stage. Every check when it is empty. */
	readonly only: ReadonlySet<string>
}

type Check = { readonly name: string; readonly run: (project: Project) => CheckResult }

const own = (run: (project: Project) => CheckResult): Check => ({ name: run.name, run })

const OWN_FAST: readonly Check[] = [own(setup), own(structure), own(layers), own(packageRules)]
/** What only the root of a monorepo can see. */
const OWN_MONOREPO: readonly Check[] = [own(packageCycles)]
const OWN_FULL: readonly Check[] = [
	own(coverage),
	own(unsafeMigrations),
	own(generated),
	// The slowest, so what the others find is on the screen first.
	own(mutation),
]

/** Every check's name, for --only. */
export const CHECK_NAMES: readonly string[] = [
	...new Set(
		[...OWN_FAST, ...OWN_MONOREPO, ...OWN_FULL].map(check => check.name).concat(TOOLS.map(tool => tool.check)),
	),
].sort()

/** The checks of the fast stage, which a full run also runs first. */
export const FAST_CHECK_NAMES: ReadonlySet<string> = new Set([
	...[...OWN_FAST, ...OWN_MONOREPO].map(check => check.name),
	...TOOLS.filter(tool => tool.stage === 'fast').map(tool => tool.check),
])

/** Cheap checks run first. onResult is called as each one finishes. */
export function verify(
	root: string,
	{ stage, only }: VerifyOptions,
	onResult: (project: string, result: TimedResult) => void,
): ProjectReport[] {
	return ['.', ...checkedWorkspaces(loadProject(root))].map(name => {
		const project = loadProject(path.join(root, name))
		const checks = checksFor(project, only.size > 0 ? 'full' : stage).filter(
			check => only.size === 0 || only.has(check.name),
		)
		const results = sharedWork(() =>
			checks.map(check => {
				const started = performance.now()
				const result = { ...runCheck(check, project), durationMs: Math.round(performance.now() - started) }
				onResult(name, result)
				return result
			}),
		)
		return { project: name, results }
	})
}

/**
 * One check that throws must not take the report of every other check with it. A config that can't be read is the
 * project's to fix, not a bug, so it still stops verify with its own message.
 */
function runCheck(check: Check, project: Project): CheckResult {
	try {
		return check.run(project)
	} catch (error) {
		if (error instanceof ConfigError) {
			throw error
		}
		return crashed(check.name, error)
	}
}

function checksFor(project: Project, stage: Stage): Check[] {
	const tools = TOOLS.filter(tool => appliesTo(tool, project))
	const toChecks = (wanted: Stage) =>
		tools
			.filter(tool => tool.stage === wanted)
			.map(tool => ({ name: tool.check, run: (target: Project) => runTool(tool, target) }))
	const fast = [...OWN_FAST, ...(project.config.kind === 'monorepo' ? OWN_MONOREPO : []), ...toChecks('fast')]
	return stage === 'fast' ? fast : [...fast, ...toChecks('full'), ...OWN_FULL]
}
